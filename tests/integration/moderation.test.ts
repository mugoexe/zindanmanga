import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportReason, Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { slugify } from "@/lib/slug";
import { addComment, deleteComment, listComments } from "@/server/comments";
import { refreshListings } from "@/server/listings";
import {
  appeal,
  decide,
  decideAppeal,
  getCase,
  listAppeals,
  listOwnDecisions,
  listQueue,
  report,
} from "@/server/moderation";
import { countUnread, listNotifications } from "@/server/notifications";
import { getPublicWork } from "@/server/public-works";
import { saveRating } from "@/server/ratings";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();

async function createUser(username: string, role: Role = "READER") {
  const user = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username, role },
  });
  return { ...user, mutedUntil: null as Date | null };
}
type TestUser = Awaited<ReturnType<typeof createUser>>;

let author: TestUser;
let ali: TestUser;
let veli: TestUser;
let mod: TestUser;
let mod2: TestUser;

async function createWork(title = "Kule") {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title,
      slug: slugify(`${title} ${randomUUID().slice(0, 6)}`),
      synopsis: "Özet.",
      genreSlug: "dram",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
      },
    },
    include: { chapters: true },
  });
  await refreshListings([work.id]);
  return { ...work, chapter: work.chapters[0]?.id ?? "" };
}

const reason = (value: Exclude<ReportReason, "FILTER">) => ({
  reason: value,
  details: "",
});
const note = "Kurallara aykırı.";
const status = async (result: Promise<{ error: { status: number } | null }>) =>
  (await result).error?.status ?? 200;

async function commentBy(user: TestUser, workId: string, body = "Kötü söz") {
  await redis.flushdb();
  await addComment(
    user,
    { kind: "work", id: workId },
    { body, isSpoiler: false },
  );
  return db.comment.findFirstOrThrow({
    where: { userId: user.id },
    orderBy: { id: "desc" },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  author = await createUser("yazar", "AUTHOR");
  ali = await createUser("ali_1");
  veli = await createUser("veli_1");
  mod = await createUser("mod_1", "MODERATOR");
  mod2 = await createUser("mod_2", "MODERATOR");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("şikâyet", () => {
  it("kendi içeriğini, göremediğini ve olmayanı şikâyet ettirmez, ikinciyi yok sayar", async () => {
    const work = await createWork();
    const target = { type: "WORK" as const, id: work.id };
    expect(await status(report(author, target, reason("SPAM")))).toBe(404);
    expect(
      await status(
        report(ali, { type: "COMMENT", id: randomUUID() }, reason("SPAM")),
      ),
    ).toBe(404);
    await db.work.update({ where: { id: work.id }, data: { status: "DRAFT" } });
    expect(await status(report(ali, target, reason("SPAM")))).toBe(404);
    await db.work.update({
      where: { id: work.id },
      data: { status: "PUBLISHED" },
    });
    expect(await status(report(ali, target, reason("SPAM")))).toBe(200);
    expect(await status(report(ali, target, reason("HATE")))).toBe(200);
    expect(await db.report.count()).toBe(1);
  });

  it("kuyrukta hedef başına tek satır, en acil ve en eski üstte", async () => {
    const [a, b, c] = [
      await createWork("A"),
      await createWork("B"),
      await createWork("C"),
    ];
    await report(ali, { type: "WORK", id: a.id }, reason("SPAM"));
    await report(ali, { type: "WORK", id: b.id }, reason("SPAM"));
    await report(veli, { type: "WORK", id: a.id }, reason("HATE"));
    await report(veli, { type: "WORK", id: c.id }, reason("SEXUAL_MINOR"));
    const queue = await listQueue();
    expect(queue.map(({ id }) => id)).toEqual([c.id, a.id, b.id]);
    expect(queue[1]).toMatchObject({ count: 2 });
    expect(queue[1]?.reasons.sort()).toEqual(["HATE", "SPAM"]);
  });

  it("içerik silinse de şikâyet anındaki metin kalır", async () => {
    const work = await createWork();
    const comment = await commentBy(veli, work.id, "Silinecek hakaret");
    await report(
      ali,
      { type: "COMMENT", id: comment.id },
      reason("HARASSMENT"),
    );
    await deleteComment(veli.id, comment.id);
    const found = await getCase({ type: "COMMENT", id: comment.id });
    expect(found?.current).toBeNull();
    expect(found?.reports[0]?.snapshot).toBe("Silinecek hakaret");
    const target = { type: "COMMENT" as const, id: comment.id };
    expect(await status(decide(mod, target, { kind: "REMOVE", note }))).toBe(
      400,
    );
    expect(await status(decide(mod, target, { kind: "WARN", note }))).toBe(200);
  });
});

describe("karar ve itiraz", () => {
  it("kaldırılan yorum gizlenir, sahibi haber alır, başka moderatör geri getirir", async () => {
    const work = await createWork();
    const comment = await commentBy(veli, work.id);
    const target = { type: "COMMENT" as const, id: comment.id };
    await report(ali, target, reason("HARASSMENT"));
    expect(await status(decide(mod, target, { kind: "REMOVE", note }))).toBe(
      200,
    );

    const place = { workId: work.id, chapterId: null, authorId: author.id };
    expect((await listComments(place)).items).toEqual([]);
    expect(await db.report.findFirst()).toMatchObject({
      status: "RESOLVED",
      closedById: mod.id,
    });
    expect((await listNotifications(veli)).items[0]).toMatchObject({
      text: "İçeriğin kurallara aykırı bulunduğu için kaldırıldı",
      href: "/hesap/kararlar",
    });
    expect(await listQueue()).toEqual([]);

    const [decision] = await listOwnDecisions(veli.id);
    expect(decision).toMatchObject({ kind: "REMOVE", note, canAppeal: true });
    expect(
      await status(appeal(ali.id, decision?.id ?? "", "Benim değil")),
    ).toBe(404);
    expect(await status(appeal(veli.id, decision?.id ?? "", "Haksız"))).toBe(
      200,
    );
    expect(await status(appeal(veli.id, decision?.id ?? "", "Tekrar"))).toBe(
      409,
    );

    const [open] = await listAppeals();
    const accept = { decision: "accept" as const, note: "Haklısın." };
    expect(await status(decideAppeal(mod, open?.id ?? "", accept))).toBe(403);
    expect(await status(decideAppeal(mod2, open?.id ?? "", accept))).toBe(200);
    expect(await status(decideAppeal(mod2, open?.id ?? "", accept))).toBe(404);
    expect((await listComments(place)).items).toHaveLength(1);
    expect((await listOwnDecisions(veli.id))[0]).toMatchObject({
      kind: "APPEAL_ACCEPTED",
    });
    expect(await countUnread(veli)).toBe(2);
  });

  it("kaldırılan eser okurdan ve keşfetten kaybolur, sahibi görür", async () => {
    const work = await createWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, reason("COPYRIGHT"));
    await decide(mod, target, { kind: "REMOVE", note });
    expect(await getPublicWork(work.slug)).toBeNull();
    expect(
      await db.work.findFirst({
        where: { id: work.id, authorId: author.id, deletedAt: null },
        select: { hiddenAt: true },
      }),
    ).toMatchObject({ hiddenAt: expect.any(Date) as Date });
  });

  it("susturulan yorum ve inceleme yazamaz, süre bitince yazar", async () => {
    const work = await createWork();
    const comment = await commentBy(veli, work.id);
    const target = { type: "COMMENT" as const, id: comment.id };
    await report(ali, target, reason("SPAM"));
    await decide(mod, target, { kind: "MUTE", days: 7, note });
    const muted = await db.user.findUniqueOrThrow({ where: { id: veli.id } });
    expect(muted.mutedUntil?.getTime()).toBeGreaterThan(
      Date.now() + 6 * 86_400_000,
    );
    const body = { body: "Yine ben", isSpoiler: false };
    const user = { ...veli, mutedUntil: muted.mutedUntil };
    expect(
      (await addComment(user, { kind: "work", id: work.id }, body)).error?.code,
    ).toBe("MUTED");
    expect(
      (
        await saveRating(user, work.id, {
          score: 1,
          review: "",
          isSpoiler: false,
        })
      ).error?.code,
    ).toBe("MUTED");
    const expired = { ...veli, mutedUntil: new Date(Date.now() - 1000) };
    await redis.flushdb();
    expect(
      (await addComment(expired, { kind: "work", id: work.id }, body)).error,
    ).toBeNull();
  });

  it("hesabı kapatır, oturumları siler; itirazla açılır", async () => {
    const target = { type: "USER" as const, id: veli.id };
    await db.session.create({
      data: {
        userId: veli.id,
        token: "x",
        expiresAt: new Date(Date.now() + 1e7),
      },
    });
    await report(ali, target, reason("IMPERSONATION"));
    await decide(mod, target, { kind: "BAN", note });
    expect(
      await db.user.findUniqueOrThrow({ where: { id: veli.id } }),
    ).toMatchObject({ status: "SUSPENDED" });
    expect(await db.session.count({ where: { userId: veli.id } })).toBe(0);
    const [decision] = await listOwnDecisions(veli.id);
    await appeal(veli.id, decision?.id ?? "", "Ben gerçeğiyim");
    const [open] = await listAppeals();
    await decideAppeal(mod2, open?.id ?? "", {
      decision: "accept",
      note: "Tamam",
    });
    expect(
      await db.user.findUniqueOrThrow({ where: { id: veli.id } }),
    ).toMatchObject({ status: "ACTIVE" });
  });

  it("reddedilen itirazda karar sürer", async () => {
    const work = await createWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, reason("SPAM"));
    await decide(mod, target, { kind: "REMOVE", note });
    const [decision] = await listOwnDecisions(author.id);
    await appeal(author.id, decision?.id ?? "", "Haksız");
    const [open] = await listAppeals();
    await decideAppeal(mod2, open?.id ?? "", {
      decision: "reject",
      note: "Hayır",
    });
    expect(await getPublicWork(work.slug)).toBeNull();
    expect((await listOwnDecisions(author.id))[0]?.kind).toBe(
      "APPEAL_REJECTED",
    );
  });

  it("moderatör ekibe ve kendine karar veremez, yönetici verebilir", async () => {
    const admin = await createUser("yonetici_1", "ADMIN");
    const target = { type: "USER" as const, id: mod2.id };
    await report(ali, target, reason("HARASSMENT"));
    expect(await status(decide(mod, target, { kind: "WARN", note }))).toBe(403);
    expect(await status(decide(mod2, target, { kind: "WARN", note }))).toBe(
      403,
    );
    expect(await status(decide(admin, target, { kind: "WARN", note }))).toBe(
      200,
    );
  });

  it("şikâyeti reddetmek kişiye bildirim göndermez", async () => {
    const work = await createWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, reason("OTHER"));
    await decide(mod, target, { kind: "REJECT", note: "Kurala aykırı değil." });
    expect(await db.report.findFirst()).toMatchObject({ status: "REJECTED" });
    expect(await countUnread(author)).toBe(0);
    expect(await listOwnDecisions(author.id)).toEqual([]);
  });

  it("karar kaydı değiştirilemez ve silinemez", async () => {
    const work = await createWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, reason("SPAM"));
    await decide(mod, target, { kind: "WARN", note });
    const action = await db.moderationAction.findFirstOrThrow();
    await expect(
      db.moderationAction.update({
        where: { id: action.id },
        data: { note: "değişti" },
      }),
    ).rejects.toThrow(/değiştirilemez/);
    await expect(
      db.moderationAction.delete({ where: { id: action.id } }),
    ).rejects.toThrow(/değiştirilemez/);
  });

  it("kademe önerisi uyarı, susturma, kapatma diye ilerler, geri alınanı saymaz", async () => {
    const work = await createWork();
    const step = async () => {
      const comment = await commentBy(veli, work.id, `Söz ${randomUUID()}`);
      const target = { type: "COMMENT" as const, id: comment.id };
      await report(ali, target, reason("SPAM"));
      return { target, suggested: (await getCase(target))?.suggested };
    };
    const first = await step();
    expect(first.suggested).toBe("WARN");
    await decide(mod, first.target, { kind: "WARN", note });
    const second = await step();
    expect(second.suggested).toBe("MUTE");
    await decide(mod, second.target, { kind: "MUTE", days: 1, note });
    await db.user.update({
      where: { id: veli.id },
      data: { mutedUntil: null },
    });
    expect((await step()).suggested).toBe("BAN");
  });
});
