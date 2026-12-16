import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  addToLibrary,
  isInLibrary,
  listContinue,
  listLibrary,
  removeFromLibrary,
} from "@/server/library";
import {
  bufferPlaces,
  flushAllProgress,
  flushProgress,
} from "@/server/progress-buffer";
import { getPosition, mergeProgress, saveProgress } from "@/server/reading";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();
let authorId: string;

async function createUser(username: string) {
  const { id } = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username },
  });
  return { id, adultConfirmedAt: null as Date | null };
}

async function createWork(title: string, ageRating: AgeRating = "GENERAL") {
  const work = await db.work.create({
    data: {
      authorId,
      title,
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: [1, 2, 3, 4].map((number) => ({
          number,
          title: "",
          // Dördüncü bölüm taslak, hiçbir sayıma girmemeli.
          ...(number < 4 && { status: "PUBLISHED", publishedAt: now }),
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  return { id: work.id, chapters: work.chapters.map(({ id }) => id) };
}

const chapterOf = (work: { chapters: string[] }, number: number) =>
  work.chapters[number - 1] ?? "";

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  authorId = (await createUser("yazar")).id;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("ilerlemenin toplu aktarılması", () => {
  it("önce Redis'e yazar, aktarınca veritabanına geçer ve Redis boşalır", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const work = await createWork("A");
    for (const position of [100, 200, 300]) {
      await saveProgress(ali, { chapterId: chapterOf(work, 1), position });
    }
    await saveProgress(veli, { chapterId: chapterOf(work, 2), position: 50 });
    expect(await db.readingProgress.count()).toBe(0);

    expect(await flushAllProgress()).toBe(2);
    const rows = await db.readingProgress.findMany({
      orderBy: { position: "asc" },
      select: { userId: true, position: true },
    });
    expect(rows).toEqual([
      { userId: veli.id, position: 50 },
      { userId: ali.id, position: 300 },
    ]);
    expect(await redis.keys("progress:user*")).toEqual([]);
    expect(await flushAllProgress()).toBe(0);
  });

  it("okur kaldığı yeri aktarımı beklemeden görür", async () => {
    const ali = await createUser("ali_1");
    const chapterId = chapterOf(await createWork("A"), 1);
    await saveProgress(ali, { chapterId, position: 420 });
    expect(await getPosition(ali.id, chapterId)).toBe(420);
  });

  it("aktarım sürerken gelen yeni yer kaybolmaz", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    const chapterId = chapterOf(work, 1);
    await saveProgress(ali, { chapterId, position: 100 });

    // Veritabanına yazıldıktan sonra, Redis temizlenmeden önce okur ilerler.
    const clear = vi.spyOn(redis, "eval").mockImplementationOnce(async () => {
      clear.mockRestore();
      await saveProgress(ali, { chapterId, position: 200 });
      return null;
    });
    await flushAllProgress();
    expect(await getPosition(ali.id, chapterId)).toBe(200);

    // Gerçek temizlik betiği değişen kaydı silmez.
    const place = { workId: work.id, chapterId, at: Date.now() + 10 };
    await bufferPlaces(ali.id, [{ ...place, position: 300 }]);
    const transaction = vi
      .spyOn(db, "$transaction")
      .mockImplementationOnce(async () => {
        await bufferPlaces(ali.id, [{ ...place, position: 350 }]);
        return [];
      });
    await flushProgress(ali.id);
    transaction.mockRestore();
    expect(await getPosition(ali.id, chapterId)).toBe(350);
  });

  it("veritabanına yazılamazsa kayıt Redis'te kalır", async () => {
    const ali = await createUser("ali_1");
    const chapterId = chapterOf(await createWork("A"), 1);
    await saveProgress(ali, { chapterId, position: 100 });
    const spy = vi
      .spyOn(db, "$transaction")
      .mockRejectedValueOnce(new Error("bağlantı yok"));
    await expect(flushAllProgress()).rejects.toThrow("bağlantı yok");
    spy.mockRestore();
    expect(await flushAllProgress()).toBe(1);
    expect(await getPosition(ali.id, chapterId)).toBe(100);
  });

  it("eski kayıt yenisini ezmez, sahipsiz kayıt diğerlerini durdurmaz", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    const chapterId = chapterOf(work, 1);
    const place = { workId: work.id, chapterId };
    await bufferPlaces(ali.id, [{ ...place, position: 500, at: 2000 }]);
    await flushAllProgress();
    await bufferPlaces(ali.id, [{ ...place, position: 100, at: 1000 }]);
    await bufferPlaces(randomUUID(), [{ ...place, position: 1, at: 1000 }]);
    const veli = await createUser("veli");
    await bufferPlaces(veli.id, [{ ...place, position: 70, at: 1000 }]);
    await flushAllProgress();
    expect(await getPosition(ali.id, chapterId)).toBe(500);
    expect(await getPosition(veli.id, chapterId)).toBe(70);
    expect(await redis.keys("progress:user*")).toEqual([]);
  });
});

describe("misafirin yerini taşıma", () => {
  it("yeni olan kalır, okunamayan bölüm atlanır", async () => {
    const ali = await createUser("ali_1");
    const [a, b, adult] = [
      await createWork("A"),
      await createWork("B"),
      await createWork("C", "AGE_18"),
    ];
    await saveProgress(ali, { chapterId: chapterOf(a, 3), position: 10 });
    const hourAgo = Date.now() - 3_600_000;
    await mergeProgress(ali, {
      places: [
        { chapterId: chapterOf(a, 1), position: 900, savedAt: hourAgo },
        { chapterId: chapterOf(b, 2), position: 400, savedAt: hourAgo },
        { chapterId: chapterOf(adult, 1), position: 5, savedAt: hourAgo },
        { chapterId: chapterOf(b, 4), position: 5, savedAt: Date.now() },
        { chapterId: randomUUID(), position: 5, savedAt: hourAgo },
      ],
    });
    const { items } = await listContinue(ali);
    expect(
      items.map((item) => [
        item.title,
        item.isAvailable && item.progress?.number,
      ]),
    ).toEqual([
      ["A", 3],
      ["B", 2],
    ]);
  });

  it("saati ileri cihaz sonraki okumayı engellemez", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    await mergeProgress(ali, {
      places: [
        {
          chapterId: chapterOf(work, 1),
          position: 5,
          savedAt: Date.now() + 9e9,
        },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await saveProgress(ali, { chapterId: chapterOf(work, 2), position: 60 });
    expect(await getPosition(ali.id, chapterOf(work, 2))).toBe(60);
  });
});

describe("kütüphane", () => {
  it("ekler, çıkarır, başkasınınkine dokunmaz", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const work = await createWork("A");
    await addToLibrary(ali, work.id);
    await addToLibrary(ali, work.id);
    expect((await listLibrary(ali)).items).toHaveLength(1);
    expect((await listLibrary(veli)).items).toEqual([]);
    await removeFromLibrary(veli.id, work.id);
    expect(await isInLibrary(ali.id, work.id)).toBe(true);
    await removeFromLibrary(ali.id, work.id);
    expect(await isInLibrary(ali.id, work.id)).toBe(false);
  });

  it("kalınan yeri, bekleyen bölümleri ve devam bağlantısını verir", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    const progress = async () => {
      const [item] = (await listContinue(ali)).items;
      return item?.isAvailable ? item.progress : undefined;
    };
    await saveProgress(ali, { chapterId: chapterOf(work, 1), position: 450 });
    expect(await progress()).toEqual({
      number: 1,
      percent: 45,
      upcoming: 2,
      chapterId: chapterOf(work, 1),
    });
    await saveProgress(ali, { chapterId: chapterOf(work, 2), position: 1000 });
    expect(await progress()).toMatchObject({
      upcoming: 1,
      chapterId: chapterOf(work, 3),
    });
    await saveProgress(ali, { chapterId: chapterOf(work, 3), position: 1000 });
    expect(await progress()).toMatchObject({ upcoming: 0 });
    // Kaldığı bölüm yayından kalkarsa taslağa götürmez.
    await db.chapter.update({
      where: { id: chapterOf(work, 3) },
      data: { status: "DRAFT" },
    });
    expect((await progress())?.chapterId).toBeUndefined();
  });

  it("yayından kalkan eserin yalnızca adı kalır, devam listesinden düşer", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    await addToLibrary(ali, work.id);
    await saveProgress(ali, { chapterId: chapterOf(work, 1), position: 10 });
    await db.work.update({
      where: { id: work.id },
      data: { status: "DRAFT", coverKey: "gizli.webp" },
    });
    expect((await listLibrary(ali)).items).toEqual([
      { id: work.id, title: "A", isAvailable: false },
    ]);
    expect((await listContinue(ali)).items).toEqual([]);
    await removeFromLibrary(ali.id, work.id);
    expect((await listLibrary(ali)).items).toEqual([]);
    expect((await addToLibrary(ali, work.id)).error?.status).toBe(404);
  });

  it("18 yaş ve üstü eser yalnızca onaylı hesapta listelenir", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    await addToLibrary(ali, work.id);
    await saveProgress(ali, { chapterId: chapterOf(work, 1), position: 10 });
    await flushProgress(ali.id);
    await db.work.update({
      where: { id: work.id },
      data: { ageRating: "AGE_18" },
    });
    expect((await listLibrary(ali)).items).toEqual([]);
    expect((await listContinue(ali)).items).toEqual([]);
    expect((await addToLibrary(ali, work.id)).error?.status).toBe(404);
    const confirmed = { ...ali, adultConfirmedAt: now };
    expect((await listLibrary(confirmed)).items).toHaveLength(1);
    expect((await listContinue(confirmed)).items).toHaveLength(1);
  });

  it("sayfalanır, sayfa başına sorgu sayısı eser sayısıyla artmaz", async () => {
    const ali = await createUser("ali_1");
    for (let i = 0; i < 23; i++) {
      const work = await createWork(`E${i}`);
      await addToLibrary(ali, work.id);
      await bufferPlaces(ali.id, [
        {
          workId: work.id,
          chapterId: chapterOf(work, 1),
          position: 1000,
          at: Date.now() + i,
        },
      ]);
    }
    for (const list of [listLibrary, listContinue]) {
      const first = await list(ali);
      const second = await list(ali, first.nextCursor);
      expect([first.items.length, second.items.length]).toEqual([20, 3]);
      expect(second.nextCursor).toBeUndefined();
      const titles = [...first.items, ...second.items].map((i) => i.title);
      expect(new Set(titles).size).toBe(23);
      expect(titles[0]).toBe("E22");
    }
    const groupBy = vi.spyOn(db.chapter, "groupBy");
    const findMany = vi.spyOn(db.chapter, "findMany");
    await listContinue(ali);
    expect([groupBy.mock.calls.length, findMany.mock.calls.length]).toEqual([
      1, 1,
    ]);
    vi.restoreAllMocks();
  });
});
