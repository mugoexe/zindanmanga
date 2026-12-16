import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { sampleWorks, toWorkData } from "../../prisma/sample-works";
import { resetDatabase } from "./reset";

const NOW = new Date();
let authorId: string;

beforeEach(async () => {
  await resetDatabase();
  authorId = (
    await db.user.create({ data: { name: "A", email: "a@example.com" } })
  ).id;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

const createWork = (
  slug: string,
  data: Partial<Prisma.WorkUncheckedCreateInput> = {},
) =>
  db.work.create({
    data: {
      authorId,
      slug,
      title: "Eser",
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      ...data,
    },
  });

const createChapter = (
  workId: string,
  number: number,
  data: Partial<Prisma.ChapterUncheckedCreateInput> = {},
) => db.chapter.create({ data: { workId, number, title: "Bölüm", ...data } });

describe("eser", () => {
  it("novel taslağı olarak açılır", async () => {
    expect(await createWork("eser")).toMatchObject({
      type: "NOVEL",
      status: "DRAFT",
      language: "tr",
      warnings: [],
      publishedAt: null,
    });
  });

  it("özgünlük onayı olmadan yayınlanamaz", async () => {
    const { id } = await createWork("eser");
    const publish = (originalConfirmedAt: Date | null) =>
      db.work.update({
        where: { id },
        data: { status: "PUBLISHED", publishedAt: NOW, originalConfirmedAt },
      });
    await expect(publish(null)).rejects.toThrow(/Work_published/);
    await expect(publish(NOW)).resolves.toMatchObject({ status: "PUBLISHED" });
  });

  it("adresi tekildir ve biçimi denetlenir", async () => {
    await createWork("eser");
    await expect(createWork("eser")).rejects.toMatchObject({ code: "P2002" });
    for (const slug of ["Eser", "eser-", "a--b", "ışık", ""]) {
      await expect(createWork(slug)).rejects.toThrow(/Work_slug_format/);
    }
    await expect(createWork("bos", { title: "  " })).rejects.toThrow(
      /Work_title_not_blank/,
    );
  });

  it("listede olmayan türü kabul etmez", async () => {
    expect(await db.genre.count()).toBe(14);
    await expect(
      createWork("eser", { genreSlug: "yok" }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("en fazla 10 etiket alır", async () => {
    const work = await createWork("eser");
    const addTag = (position: number) =>
      db.workTag.create({
        data: {
          work: { connect: { id: work.id } },
          position,
          tag: { create: { slug: `e${position}`, name: `e${position}` } },
        },
      });
    for (let i = 0; i < 10; i++) await addTag(i);
    await expect(addTag(10)).rejects.toThrow(/WorkTag_position_range/);
    await expect(
      db.workTag.create({
        data: {
          workId: work.id,
          position: 0,
          tagId: (await db.tag.create({ data: { slug: "x", name: "x" } })).id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("eseri olan kullanıcı satırı silinemez", async () => {
    await createWork("eser");
    await expect(
      db.user.delete({ where: { id: authorId } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("bölüm", () => {
  it("numara eser içinde tekildir, silinince yeniden kullanılır", async () => {
    const [a, b] = [await createWork("a"), await createWork("b")];
    const first = await createChapter(a.id, 1);
    await createChapter(b.id, 1);
    await expect(createChapter(a.id, 1)).rejects.toMatchObject({
      code: "P2002",
    });

    await db.chapter.update({
      where: { id: first.id },
      data: { deletedAt: NOW },
    });
    await expect(createChapter(a.id, 1)).resolves.toMatchObject({ number: 1 });
  });

  it("durumu ile tarihleri çelişemez", async () => {
    const { id } = await createWork("eser");
    const invalid: [Partial<Prisma.ChapterUncheckedCreateInput>, RegExp][] = [
      [{ status: "SCHEDULED" }, /Chapter_scheduled/],
      [{ status: "DRAFT", publishAt: NOW }, /Chapter_scheduled/],
      [{ status: "PUBLISHED" }, /Chapter_published/],
      [{ number: 0 }, /Chapter_number_positive/],
      [{ wordCount: -1 }, /Chapter_word_count/],
    ];
    for (const [data, error] of invalid) {
      await expect(createChapter(id, 1, data)).rejects.toThrow(error);
    }
    await expect(
      createChapter(id, 1, { status: "SCHEDULED", publishAt: NOW }),
    ).resolves.toBeTruthy();
  });
});

describe("okuma", () => {
  it("ilerleme başka eserin bölümünü gösteremez", async () => {
    const [a, b] = [await createWork("a"), await createWork("b")];
    const [own, other] = [
      await createChapter(a.id, 1),
      await createChapter(b.id, 1),
    ];
    const save = (chapterId: string, position = 0) =>
      db.readingProgress.create({
        data: { userId: authorId, workId: a.id, chapterId, position },
      });

    await expect(save(other.id)).rejects.toMatchObject({ code: "P2003" });
    await expect(save(own.id, 1001)).rejects.toThrow(/position_range/);
    await save(own.id, 1000);
    await expect(save(own.id)).rejects.toMatchObject({ code: "P2002" });
  });

  it("okur silinince kütüphanesi gider, eser kalır", async () => {
    const work = await createWork("eser");
    const reader = await db.user.create({
      data: { name: "B", email: "b@example.com" },
    });
    const item = { userId: reader.id, workId: work.id };
    await db.libraryItem.create({ data: item });
    await expect(db.libraryItem.create({ data: item })).rejects.toMatchObject({
      code: "P2002",
    });

    await db.user.delete({ where: { id: reader.id } });
    expect(await db.libraryItem.count()).toBe(0);
    expect(await db.work.count()).toBe(1);
  });
});

it("örnek eserler kurallara uyar, silinince her şeyi temizlenir", async () => {
  for (const sample of sampleWorks) {
    const { id } = await db.work.create({
      data: toWorkData(authorId, sample, NOW),
    });
    const chapters = await db.chapter.findMany({ where: { workId: id } });
    expect(chapters).toHaveLength(sample.chapters.length);
    expect(chapters.every(({ wordCount }) => wordCount > 0)).toBe(true);
  }
  await db.work.deleteMany();
  expect(await db.chapter.count()).toBe(0);
  expect(await db.chapterText.count()).toBe(0);
  expect(await db.workTag.count()).toBe(0);
});
