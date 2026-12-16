import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating, WorkStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  deleteRating,
  getOwnRating,
  getRatingSummary,
  listReviews,
  saveRating,
} from "@/server/ratings";
import { saveProgress } from "@/server/reading";
import { resetDatabase } from "./reset";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag,
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();

async function createUser(username: string) {
  const { id } = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username },
  });
  return { id, username, adultConfirmedAt: null as Date | null };
}
type TestUser = Awaited<ReturnType<typeof createUser>>;

async function createWork({
  status = "PUBLISHED" as WorkStatus,
  ageRating = "GENERAL" as AgeRating,
} = {}) {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Eser",
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status,
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "",
          status: "PUBLISHED",
          publishedAt: now,
        },
      },
    },
    include: { chapters: true },
  });
  return { id: work.id, chapter: work.chapters[0]?.id ?? "" };
}

let author: TestUser;
let ali: TestUser;

const rate = (score: number, review = "", isSpoiler = false) => ({
  score,
  review,
  isSpoiler,
});

async function createReader(username: string, work: { id: string }) {
  const user = await createUser(username);
  await markRead(user, work.id);
  return user;
}

async function markRead(user: TestUser, workId: string) {
  const chapter = await db.chapter.findFirstOrThrow({ where: { workId } });
  await db.readingProgress.create({
    data: { userId: user.id, workId, chapterId: chapter.id, position: 0 },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  revalidateTag.mockClear();
  author = await createUser("yazar");
  ali = await createUser("ali_1");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("puan verme", () => {
  it("önce bölüm açmayı ister, yeni açılan bölüm hemen sayılır", async () => {
    const work = await createWork();
    expect((await saveRating(ali, work.id, rate(5))).error?.code).toBe(
      "NOT_READ",
    );
    // İlerleme henüz yalnızca Redis'te.
    await saveProgress(ali, { chapterId: work.chapter, position: 0 });
    expect((await saveRating(ali, work.id, rate(5))).error).toBeNull();
    expect(revalidateTag).toHaveBeenCalledWith(`rating:${work.id}`, {
      expire: 0,
    });
  });

  it("aynı anda gelen isteklerde bile kişi başına tek puan kalır", async () => {
    const work = await createWork();
    await markRead(ali, work.id);
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((score) => saveRating(ali, work.id, rate(score))),
    );
    expect(results.every(({ error }) => error === null)).toBe(true);
    expect(await db.rating.count()).toBe(1);

    await saveRating(ali, work.id, rate(2, "Fikrim değişti", true));
    expect(await getOwnRating(ali.id, work.id)).toEqual({
      rating: { score: 2, review: "Fikrim değişti", isSpoiler: true },
      canRate: true,
    });
  });

  it("yazara, adsız üyeye ve görünmeyen esere kapalıdır", async () => {
    const open = await createWork();
    const draft = await createWork({ status: "DRAFT" });
    const adult = await createWork({ ageRating: "AGE_18" });
    for (const { id } of [open, draft, adult]) {
      await markRead(ali, id);
      await markRead(author, id);
    }
    const status = async (user: TestUser, id: string) =>
      (await saveRating(user, id, rate(5))).error?.status ?? 200;
    expect(await status(author, open.id)).toBe(404);
    expect(await status(ali, draft.id)).toBe(404);
    expect(await status(ali, adult.id)).toBe(404);
    expect(await status({ ...ali, adultConfirmedAt: now }, adult.id)).toBe(200);
    const nameless = { ...ali, username: null };
    expect((await saveRating(nameless, open.id, rate(5))).error?.code).toBe(
      "USERNAME_REQUIRED",
    );
  });

  it("aynı uzun incelemeyi başka esere yazdırmaz, hızı sınırlar", async () => {
    const [a, b] = [await createWork(), await createWork()];
    await markRead(ali, a.id);
    await markRead(ali, b.id);
    const review = "Bu kitabı okuyan kanalıma da baksın";
    expect((await saveRating(ali, a.id, rate(5, review))).error).toBeNull();
    // Kendi incelemesini değiştirmeden puanını değiştirebilir.
    expect((await saveRating(ali, a.id, rate(4, review))).error).toBeNull();
    expect((await saveRating(ali, b.id, rate(5, review))).error?.code).toBe(
      "REVIEW_REPEATED",
    );
    let last = null;
    for (let i = 0; i < 8; i++) {
      last = (await saveRating(ali, a.id, rate(3))).error;
    }
    expect(last?.status).toBe(429);
  });

  it("yalnızca kendi puanını siler", async () => {
    const work = await createWork();
    const veli = await createReader("veli_1", work);
    await markRead(ali, work.id);
    await saveRating(ali, work.id, rate(5));
    await saveRating(veli, work.id, rate(1));
    await deleteRating(ali.id, work.id);
    expect(await db.rating.findMany({ select: { userId: true } })).toEqual([
      { userId: veli.id },
    ]);
  });

  it("veritabanı sınır dışı puanı kabul etmez", async () => {
    const work = await createWork();
    await expect(
      db.rating.create({
        data: { userId: ali.id, workId: work.id, score: 6 },
      }),
    ).rejects.toThrow();
  });
});

describe("ortalama", () => {
  it("3 puandan sonra görünür, kapalı hesabı saymaz", async () => {
    const work = await createWork();
    const readers = [];
    for (const [i, score] of [5, 4, 4, 1].entries()) {
      const reader = await createReader(`okur_${i}`, work);
      await saveRating(reader, work.id, rate(score));
      readers.push(reader);
      if (i === 1) {
        expect(await getRatingSummary(work.id)).toEqual({
          count: 2,
          average: null,
        });
      }
    }
    expect(await getRatingSummary(work.id)).toEqual({
      count: 4,
      average: 3.5,
    });
    await db.user.update({
      where: { id: readers[3]?.id },
      data: { status: "SUSPENDED" },
    });
    const summary = await getRatingSummary(work.id);
    expect(summary.count).toBe(3);
    expect(summary.average).toBeCloseTo(13 / 3);
  });
});

describe("incelemeler", () => {
  it("yazısız puanı, kapalı hesabı ve kişinin kendisini listelemez, sayfalar", async () => {
    const work = await createWork();
    const readers = [];
    for (let i = 0; i < 12; i++) {
      const reader = await createReader(`okur_${i}`, work);
      await saveRating(reader, work.id, rate(4, `İnceleme ${i}`));
      readers.push(reader);
    }
    await markRead(ali, work.id);
    await saveRating(ali, work.id, rate(1));

    const first = await listReviews(work.id);
    expect(first.items).toHaveLength(10);
    expect(first.items[0]).toMatchObject({ review: "İnceleme 11", score: 4 });
    const second = await listReviews(work.id, undefined, first.next);
    expect(second.items.map(({ review }) => review)).toEqual([
      "İnceleme 1",
      "İnceleme 0",
    ]);
    expect(second.next).toBeUndefined();

    await db.user.update({
      where: { id: readers[11]?.id },
      data: { deletedAt: now },
    });
    const own = await listReviews(work.id, readers[10]?.id);
    expect(own.items[0]?.review).toBe("İnceleme 9");
  });
});
