import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { hashPassword } from "@/lib/security/password";
import { closeAccount, purgeClosedAccounts } from "@/server/account";
import { restoreAccount } from "@/server/account-restore";
import { exportUserData } from "@/server/data-export";
import { applyRetention } from "@/server/retention";
import { resetDatabase } from "./reset";

const deleted = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/storage", () => ({
  putObject: vi.fn(),
  deleteObject: async (key: string) => void deleted.push(key),
}));

const DAY = 86_400_000;
const PASSWORD = "uzun-bir-sifre";
const now = new Date();
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

async function createUser(username: string) {
  const user = await db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      image: "/api/avatars/a.webp",
      adultConfirmedAt: now,
    },
  });
  await db.account.create({
    data: {
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    },
  });
  return user;
}

async function createWork(authorId: string, slug: string) {
  return db.work.create({
    data: {
      authorId,
      title: slug,
      slug,
      synopsis: "Özet",
      genreSlug: "dram",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      coverKey: `${slug}.webp`,
      chapters: {
        create: {
          number: 1,
          title: "",
          status: "PUBLISHED",
          publishedAt: now,
          text: { create: { content: { type: "doc", content: [] } } },
        },
      },
    },
  });
}

let writer: Awaited<ReturnType<typeof createUser>>;
let reader: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  deleted.length = 0;
  writer = await createUser("yazar_1");
  reader = await createUser("okur_1");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("hesap silme", () => {
  it("şifreyle kapanır, 30 gün içinde geri açılır, sonra açılmaz", async () => {
    expect((await closeAccount(writer.id, "yanlis")).error?.code).toBe(
      "INVALID_PASSWORD",
    );
    await db.pushSubscription.create({
      data: {
        userId: writer.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/kapanan",
        p256dh: "a",
        auth: "b",
      },
    });
    expect((await closeAccount(writer.id, PASSWORD)).error).toBeNull();
    // Kapanan hesabın tarayıcı bildirimi hemen durur.
    expect(await db.pushSubscription.count()).toBe(0);
    expect(await restoreAccount(writer.id)).toBe(true);
    await db.user.update({
      where: { id: writer.id },
      data: { deletedAt: daysAgo(31) },
    });
    expect(await restoreAccount(writer.id)).toBe(false);
  });

  it("süre dolunca kişisel veri ve içerik kalıcı silinir, kayıtlar kalır", async () => {
    const own = await createWork(writer.id, "yazarin-eseri");
    const other = await createWork(reader.id, "okurun-eseri");
    const comment = await db.comment.create({
      data: { workId: other.id, userId: writer.id, body: "Güzel olmuş" },
    });
    await db.comment.create({
      data: {
        workId: other.id,
        userId: reader.id,
        parentId: comment.id,
        body: "Teşekkürler",
      },
    });
    await db.comment.create({
      data: { workId: own.id, userId: reader.id, body: "Devamı?" },
    });
    await db.rating.create({
      data: { workId: other.id, userId: writer.id, score: 5, review: "Harika" },
    });
    await db.follow.create({
      data: { userId: reader.id, authorId: writer.id },
    });
    await db.libraryItem.create({
      data: { userId: writer.id, workId: other.id },
    });
    await db.moderationAction.create({
      data: { kind: "WARN", userId: writer.id, note: "Uyarı" },
    });
    await db.user.update({
      where: { id: writer.id },
      data: { deletedAt: daysAgo(31) },
    });
    // Bekleme süresindeki hesap dokunulmaz.
    await db.user.update({
      where: { id: reader.id },
      data: { deletedAt: daysAgo(29) },
    });

    expect(await purgeClosedAccounts(now)).toBe(1);
    expect(await purgeClosedAccounts(now)).toBe(0);

    const user = await db.user.findUniqueOrThrow({ where: { id: writer.id } });
    expect(user).toMatchObject({
      name: "Silinmiş kullanıcı",
      username: null,
      image: null,
      adultConfirmedAt: null,
      purgedAt: now,
    });
    expect(user.email).not.toContain("yazar_1");
    expect(await db.work.count({ where: { authorId: writer.id } })).toBe(0);
    expect(await db.chapterText.count()).toBe(1);
    expect(
      await db.comment.findUniqueOrThrow({ where: { id: comment.id } }),
    ).toMatchObject({ body: "" });
    expect(await db.rating.count({ where: { userId: writer.id } })).toBe(0);
    expect(await db.follow.count()).toBe(0);
    expect(await db.libraryItem.count()).toBe(0);
    expect(await db.account.count({ where: { userId: writer.id } })).toBe(0);
    expect(
      await db.moderationAction.count({ where: { userId: writer.id } }),
    ).toBe(1);
    expect(deleted.sort()).toEqual([
      "avatars/a.webp",
      "covers/yazarin-eseri.webp",
    ]);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: reader.id } })).purgedAt,
    ).toBeNull();
  });
});

describe("veri dışa aktarma", () => {
  it("kendi verisini verir, güvenlik sırlarını vermez", async () => {
    await createWork(writer.id, "yazarin-eseri");
    const data = await exportUserData(writer.id);
    expect(data.user.email).toBe("yazar_1@example.com");
    expect(data.works[0]?.chapters[0]?.text?.content).toEqual({
      type: "doc",
      content: [],
    });
    expect(JSON.stringify(data)).not.toMatch(/argon2|password|token/i);
  });
});

describe("saklama", () => {
  it("süresi dolan şikâyet kopyası, bildiren bilgisi ve oturumlar silinir", async () => {
    const report = (closedAt: Date) => ({
      reporterId: reader.id,
      targetType: "USER" as const,
      targetId: writer.id,
      ownerId: writer.id,
      reason: "SPAM" as const,
      snapshot: "kopya",
      path: "/",
      priority: 1,
      status: "REJECTED" as const,
      closedAt,
    });
    await db.report.create({ data: report(daysAgo(400)) });
    await db.report.create({
      data: { ...report(daysAgo(10)), targetId: reader.id },
    });
    await db.session.create({
      data: { userId: reader.id, token: "eski", expiresAt: daysAgo(40) },
    });
    await db.session.create({
      data: { userId: reader.id, token: "yeni", expiresAt: daysAgo(-1) },
    });
    expect(await applyRetention(now)).toMatchObject({
      reports: 1,
      sessions: 1,
    });
    expect(
      (await db.report.findMany({ orderBy: { createdAt: "asc" } })).map(
        ({ snapshot }) => snapshot,
      ),
    ).toEqual(["", "kopya"]);
    expect(await applyRetention(now)).toMatchObject({
      reports: 0,
      sessions: 0,
    });
  });
});
