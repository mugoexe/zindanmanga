import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as unsubscribe } from "@/app/api/unsubscribe/route";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  readUnsubscribeToken,
  unsubscribeToken,
} from "@/lib/security/unsubscribe-token";
import { setChapterStatus } from "@/server/chapters";
import { addComment, deleteComment } from "@/server/comments";
import { lastDigestHour, sendDigests } from "@/server/digest";
import {
  countFollowers,
  follow,
  isFollowing,
  unfollow,
} from "@/server/follows";
import {
  announceChapters,
  countUnread,
  deleteOldNotifications,
  getNotificationSettings,
  listNotifications,
  markRead,
  saveNotificationSettings,
} from "@/server/notifications";
import { resetDatabase } from "./reset";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mail", () => ({ sendMail }));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();
const ALL = { newChapter: true, reply: true, follower: true };

async function createUser(username: string, adultConfirmedAt?: Date) {
  const { id } = await db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      emailVerified: true,
      username,
      adultConfirmedAt,
    },
  });
  return { id, username, adultConfirmedAt: adultConfirmedAt ?? null };
}
type TestUser = Awaited<ReturnType<typeof createUser>>;

let author: TestUser;
let ali: TestUser;
let veli: TestUser;

/** Yayında eser. Bölümleri duyurulmamıştır. */
async function createWork(count = 1, ageRating: AgeRating = "GENERAL") {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Uzun $& Yol",
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: Array.from({ length: count }, (_, i) => ({
          number: i + 1,
          title: "",
          wordCount: 5,
          status: "PUBLISHED" as const,
          publishedAt: now,
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  return {
    id: work.id,
    slug: work.slug,
    chapters: work.chapters.map(({ id }) => id),
  };
}

const onWork = (id: string) => ({ kind: "work" as const, id });
const onAuthor = (id: string) => ({ kind: "author" as const, id });
const texts = async (user: TestUser) =>
  (await listNotifications(user)).items.map(({ text }) => text);

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  sendMail.mockReset();
  author = await createUser("yazar");
  ali = await createUser("ali_1");
  veli = await createUser("veli_1");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("takip", () => {
  it("bir kez sayılır, bırakıp yeniden takip etmek ikinci bildirimi göndermez", async () => {
    await Promise.all([1, 2, 3].map(() => follow(ali, onAuthor(author.id))));
    expect(await countFollowers(author.id)).toBe(1);
    await unfollow(ali.id, onAuthor(author.id));
    expect(await isFollowing(ali.id, onAuthor(author.id))).toBe(false);
    await follow(ali, onAuthor(author.id));
    expect(await texts(author)).toEqual(["ali_1 seni takip etmeye başladı"]);
  });

  it("kendini, kendi eserini ve göremediği eseri takip ettirmez", async () => {
    const work = await createWork();
    const adult = await createWork(1, "AGE_18");
    const status = async (
      user: TestUser,
      target: Parameters<typeof follow>[1],
    ) => (await follow(user, target)).error?.status ?? 200;
    expect(await status(author, onAuthor(author.id))).toBe(404);
    expect(await status(author, onWork(work.id))).toBe(404);
    expect(await status(ali, onWork(adult.id))).toBe(404);
    expect(await status(ali, onAuthor(randomUUID()))).toBe(404);
    expect(await status(ali, onWork(work.id))).toBe(200);
    await expect(
      db.follow.create({ data: { userId: ali.id } }),
    ).rejects.toThrow();
  });
});

describe("yeni bölüm duyurusu", () => {
  it("eseri ve yazarı takip edene tek bildirim, yinelemede hiç göndermez", async () => {
    const work = await createWork();
    await follow(ali, onWork(work.id));
    await follow(ali, onAuthor(author.id));
    await follow(veli, onAuthor(author.id));
    expect(await announceChapters()).toBe(1);
    expect(await announceChapters()).toBe(0);
    expect(await texts(ali)).toEqual(["Uzun $& Yol: Bölüm 1 yayımlandı"]);
    expect((await listNotifications(veli)).items[0]).toMatchObject({
      href: `/oku/${work.slug}/${work.chapters[0]}`,
      isUnread: true,
    });

    // Geri çekilip yeniden yayımlanan bölüm bir daha duyurulmaz.
    const id = work.chapters[0] ?? "";
    await setChapterStatus(author.id, id, { status: "DRAFT" });
    expect(await countUnread(ali)).toBe(0);
    await setChapterStatus(author.id, id, { status: "PUBLISHED" });
    expect(await announceChapters()).toBe(0);
    expect(await countUnread(ali)).toBe(1);
  });

  it("yarıda kalan duyuru baştan denenir, kimseye iki kez gitmez", async () => {
    const work = await createWork();
    await follow(ali, onWork(work.id));
    const spy = vi
      .spyOn(db, "$transaction")
      .mockRejectedValueOnce(new Error("bağlantı yok"));
    expect(await announceChapters()).toBe(0);
    spy.mockRestore();
    await follow(veli, onWork(work.id));
    expect(await announceChapters()).toBe(1);
    expect(await countUnread(ali)).toBe(1);
    expect(await countUnread(veli)).toBe(1);
  });

  it("birlikte çıkan bölümler tek bildirimdir, düzenlenme zamanı değişmez", async () => {
    const work = await createWork(3);
    await follow(ali, onWork(work.id));
    const read = () =>
      db.chapter.findMany({
        orderBy: { number: "asc" },
        select: { updatedAt: true },
      });
    const before = await read();
    await announceChapters();
    expect(await texts(ali)).toEqual(["Uzun $& Yol: 3 yeni bölüm yayımlandı"]);
    expect(await read()).toEqual(before);
  });

  it("500'den çok takipçide de herkese ulaşır", async () => {
    const work = await createWork();
    const users = await db.user.createManyAndReturn({
      data: Array.from({ length: 1001 }, (_, i) => ({
        name: "Okur",
        email: `okur${i}@example.com`,
      })),
      select: { id: true },
    });
    await db.follow.createMany({
      data: users.map(({ id }) => ({ userId: id, workId: work.id })),
    });
    await announceChapters();
    expect(await db.notification.count()).toBe(1001);
  });

  it("ayarı kapatana, hesabı kapalı olana ve yaşı onaysıza gitmez", async () => {
    const adult = await createUser("yetiskin", now);
    const closed = await createUser("kapali", now);
    const work = await createWork(1, "AGE_18");
    await db.follow.createMany({
      data: [ali, adult, closed].map(({ id }) => ({
        userId: id,
        workId: work.id,
      })),
    });
    await db.user.update({
      where: { id: closed.id },
      data: { deletedAt: now },
    });
    await announceChapters();
    const sent = await db.notification.findMany({ select: { userId: true } });
    expect(sent).toEqual([{ userId: adult.id }]);

    const open = await createWork();
    await follow(veli, onWork(open.id));
    await saveNotificationSettings(veli.id, {
      ...ALL,
      newChapter: false,
      emailDigest: false,
    });
    await announceChapters();
    expect(await countUnread(veli)).toBe(0);
  });
});

describe("yanıt bildirimi", () => {
  it("yorumun sahibine gider, yanıt silinince kaybolur", async () => {
    const work = await createWork();
    const body = (value: string) => ({ body: value, isSpoiler: false });
    await addComment(
      ali,
      { kind: "chapter", id: work.chapters[0] ?? "" },
      body("Kök"),
    );
    const root = await db.comment.findFirstOrThrow();
    const target = { kind: "comment" as const, id: root.id };
    await addComment(ali, target, body("Kendi yanıtım"));
    expect(await countUnread(ali)).toBe(0);
    await addComment(veli, target, body("Yanıt"));
    const { items } = await listNotifications(ali);
    expect(items).toMatchObject([
      {
        text: "veli_1 yorumuna yanıt verdi: Uzun $& Yol",
        href: `/oku/${work.slug}/${work.chapters[0]}?yorum=${root.id}#yorumlar`,
      },
    ]);
    const reply = await db.comment.findFirstOrThrow({
      where: { userId: veli.id },
    });
    await deleteComment(veli.id, reply.id);
    expect(await countUnread(ali)).toBe(0);
  });
});

describe("okundu ve sayfalama", () => {
  it("yalnızca kendi bildirimini okundu yapar, eskileri temizler", async () => {
    for (const name of ["a_1", "b_1", "c_1"]) {
      await follow(await createUser(name), onAuthor(author.id));
    }
    const { items } = await listNotifications(author);
    const id = items[0]?.id ?? "";
    await markRead(ali.id, id);
    await markRead(ali.id);
    expect(await countUnread(author)).toBe(3);
    await markRead(author.id, id);
    expect(await countUnread(author)).toBe(2);
    await markRead(author.id);
    expect(await countUnread(author)).toBe(0);

    await db.notification.updateMany({
      where: { id },
      data: { createdAt: new Date(now.getTime() - 91 * 86_400_000) },
    });
    expect(await deleteOldNotifications(now)).toBe(1);
  });

  it("20'şer gösterir", async () => {
    const users = await db.user.createManyAndReturn({
      data: Array.from({ length: 21 }, (_, i) => ({
        name: `Okur ${i}`,
        email: `okur${i}@example.com`,
      })),
      select: { id: true },
    });
    await db.notification.createMany({
      data: users.map(({ id }) => ({
        userId: author.id,
        type: "FOLLOWER" as const,
        actorId: id,
        key: `follower:${id}`,
      })),
    });
    const first = await listNotifications(author);
    expect(first.items).toHaveLength(20);
    const second = await listNotifications(author, first.next);
    expect(second.items.map(({ text }) => text)).toEqual([
      "Okur 0 seni takip etmeye başladı",
    ]);
    expect(second.next).toBeUndefined();
  });
});

describe("e-posta özeti", () => {
  const evening = (day: string) => new Date(`${day}T18:30:00+03:00`);

  async function subscribe(user: TestUser) {
    await saveNotificationSettings(user.id, { ...ALL, emailDigest: true });
    // Bir gün önce abone olmuş sayılır.
    const at = new Date("2030-01-01T12:00:00+03:00");
    await db.notificationSettings.update({
      where: { userId: user.id },
      data: { digestTriedAt: at, digestedUntil: at },
    });
  }
  const notify = (userId: string, key: string, createdAt: Date) =>
    db.notification.create({
      data: { userId, type: "FOLLOWER", actorId: veli.id, key, createdAt },
    });

  it("akşam 18.00 sınırını Türkiye saatiyle bulur", () => {
    const at = (value: string) => lastDigestHour(new Date(value)).toISOString();
    expect(at("2030-01-02T17:59:00+03:00")).toBe("2030-01-01T15:00:00.000Z");
    expect(at("2030-01-02T18:00:00+03:00")).toBe("2030-01-02T15:00:00.000Z");
    expect(at("2030-01-03T00:30:00+03:00")).toBe("2030-01-02T15:00:00.000Z");
  });

  it("baştan kapalıdır", async () => {
    expect((await getNotificationSettings(ali.id)).emailDigest).toBe(false);
    await notify(ali.id, "x", now);
    expect(await sendDigests(evening("2030-01-02"))).toBe(0);
  });

  it("günde en fazla bir kez, yalnızca yeni ve okunmamış varsa gider", async () => {
    await subscribe(ali);
    expect(await sendDigests(evening("2030-01-02"))).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();

    await notify(ali.id, "a", new Date("2030-01-03T10:00:00+03:00"));
    // Saat gelmeden gitmez.
    expect(await sendDigests(new Date("2030-01-03T17:00:00+03:00"))).toBe(0);
    const results = await Promise.all([
      sendDigests(evening("2030-01-03")),
      sendDigests(evening("2030-01-03")),
    ]);
    expect(results.reduce((a, b) => a + b)).toBe(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0]?.[0] as {
      to: string;
      text: string;
      headers: Record<string, string>;
    };
    expect(mail.to).toBe("ali_1@example.com");
    expect(mail.text).toContain("- 1 yeni takipçi");
    // Başkasının seçtiği ad e-postaya girmez.
    expect(mail.text).not.toContain("veli_1");
    expect(mail.headers["List-Unsubscribe"]).toContain("/api/unsubscribe?");

    // Aynı bildirim ertesi gün yeniden gönderilmez.
    expect(await sendDigests(evening("2030-01-04"))).toBe(0);
  });

  it("gönderilemeyen özet ertesi gün denenir, aynı akşam üst üste denenmez", async () => {
    await subscribe(ali);
    await notify(ali.id, "a", new Date("2030-01-02T10:00:00+03:00"));
    sendMail.mockRejectedValueOnce(new Error("SMTP kapalı"));
    expect(await sendDigests(evening("2030-01-02"))).toBe(0);
    expect(await sendDigests(evening("2030-01-02"))).toBe(0);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(await sendDigests(evening("2030-01-03"))).toBe(1);
  });

  it("yeni bölümleri yazar, yeniden açınca eskileri göndermez", async () => {
    const work = await createWork(2);
    await follow(ali, onWork(work.id));
    await announceChapters();
    await saveNotificationSettings(ali.id, { ...ALL, emailDigest: true });
    expect(await sendDigests(evening("2030-01-02"))).toBe(0);

    await subscribe(ali);
    await db.notification.updateMany({
      data: { createdAt: new Date("2030-01-02T10:00:00+03:00") },
    });
    expect(await sendDigests(evening("2030-01-02"))).toBe(1);
    expect(sendMail.mock.calls[0]?.[0]).toMatchObject({
      text: expect.stringContaining("- Uzun $& Yol: 2 yeni bölüm") as string,
    });
  });

  it("imzalı bağlantı yalnızca o kişinin özetini kapatır", async () => {
    await subscribe(ali);
    await subscribe(veli);
    const token = unsubscribeToken(ali.id);
    expect(readUnsubscribeToken(token)).toBe(ali.id);
    const forged = `${veli.id}.${token.split(".")[1]}`;
    const post = (value: string) =>
      unsubscribe(
        new Request(
          `http://localhost/api/unsubscribe?anahtar=${encodeURIComponent(value)}`,
          { method: "POST" },
        ),
      );
    for (const bad of [forged, "", ".", `${ali.id}.`, "x.y"]) {
      expect((await post(bad)).status).toBe(400);
    }
    expect((await post(token)).status).toBe(200);
    expect((await getNotificationSettings(ali.id)).emailDigest).toBe(false);
    expect((await getNotificationSettings(veli.id)).emailDigest).toBe(true);
  });
});
