import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import {
  getPublicChapter,
  getPublicWork,
  listPublicChapters,
} from "@/server/public-works";
import { resetDatabase } from "./reset";

// Önbelleğin kendisi uçtan uca testte denenir, burada sorgular sınanır.
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const SLUG = "isik-kulesi";
let workId: string;
let authorId: string;

const addChapter = (
  number: number,
  data: Partial<Prisma.ChapterUncheckedCreateInput> = {},
) =>
  db.chapter.create({
    data: {
      workId,
      number,
      title: `B${number}`,
      status: "PUBLISHED",
      publishedAt: new Date(),
      ...data,
    },
  });

beforeEach(async () => {
  await resetDatabase();
  const author = await db.user.create({
    data: { name: "Ayşe", email: "gizli@example.com", username: "ayse" },
  });
  authorId = author.id;
  const work = await db.work.create({
    data: {
      authorId,
      title: "Işık Kulesi",
      slug: SLUG,
      synopsis: "Özet",
      genreSlug: "dram",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: new Date(),
      publishedAt: new Date(),
    },
  });
  workId = work.id;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

describe("herkese açık eser", () => {
  it("yalnızca yayındaki bölümleri sayar, e-posta sızdırmaz", async () => {
    await addChapter(1);
    await addChapter(2, { status: "DRAFT", publishedAt: null });
    await addChapter(3);
    await addChapter(4, {
      status: "SCHEDULED",
      publishedAt: null,
      publishAt: new Date(Date.now() + 60_000),
    });
    await addChapter(5, { deletedAt: new Date() });

    const work = await getPublicWork(SLUG);
    expect(work).toMatchObject({
      isAdult: false,
      chapterCount: 2,
      first: { number: 1 },
      latest: { number: 3 },
    });
    expect(JSON.stringify(work)).not.toContain("gizli@example.com");
    const { items } = await listPublicChapters(SLUG, false);
    expect(items.map(({ number }) => number)).toEqual([1, 3]);
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      "taslak eser",
      () =>
        db.work.update({ where: { id: workId }, data: { status: "DRAFT" } }),
    ],
    [
      "silinmiş eser",
      () =>
        db.work.update({
          where: { id: workId },
          data: { deletedAt: new Date() },
        }),
    ],
    [
      "askıya alınmış yazar",
      () =>
        db.user.update({
          where: { id: authorId },
          data: { status: "SUSPENDED" },
        }),
    ],
    [
      "kapanmış hesap",
      () =>
        db.user.update({
          where: { id: authorId },
          data: { deletedAt: new Date() },
        }),
    ],
  ])("%s hiçbir yoldan görünmez", async (_name, hide) => {
    const { id } = await addChapter(1);
    expect(await getPublicChapter(SLUG, id)).not.toBeNull();
    await hide();
    expect(await getPublicWork(SLUG)).toBeNull();
    expect((await listPublicChapters(SLUG, false)).items).toEqual([]);
    expect(await getPublicChapter(SLUG, id)).toBeNull();
  });

  it("18 yaş ve üstü eserin hiçbir bilgisi dönmez", async () => {
    const { id } = await addChapter(1);
    await db.work.update({
      where: { id: workId },
      data: { ageRating: "AGE_18" },
    });
    expect(await getPublicWork(SLUG)).toEqual({ isAdult: true });
    expect(await getPublicWork(SLUG, true)).toMatchObject({ isAdult: false });
    expect(await getPublicChapter(SLUG, id)).toBeNull();
  });

  it("bölüm yalnızca kendi eserinin adresinden ve yayındayken açılır", async () => {
    const { id } = await addChapter(1, { status: "DRAFT", publishedAt: null });
    expect(await getPublicChapter(SLUG, id)).toBeNull();
    const published = await addChapter(2);
    expect(await getPublicChapter("baska-eser", published.id)).toBeNull();
  });

  it("bölümler iki yönde sayfalanır", async () => {
    await db.chapter.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        workId,
        number: i + 1,
        title: "",
        status: "PUBLISHED" as const,
        publishedAt: new Date(),
      })),
    });
    const first = await listPublicChapters(SLUG, false);
    const second = await listPublicChapters(SLUG, false, first.next);
    expect([first.items.length, first.next]).toEqual([50, 50]);
    expect(second.items[0]?.number).toBe(51);
    expect(second.next).toBeUndefined();
    const newest = await listPublicChapters(SLUG, true);
    expect([newest.items[0]?.number, newest.next]).toEqual([60, 11]);
  });
});
