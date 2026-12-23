import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating, WorkStage, WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { turkeyDate } from "@/lib/format-date";
import { redis } from "@/lib/redis";
import { slugify } from "@/lib/slug";
import { refreshListings } from "@/server/listings";
import { getContinueShelf, getShelves, setEditorPick } from "@/server/shelves";
import { expireAuthor, expireWorks } from "@/server/work-cache";
import { resetDatabase } from "./reset";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag,
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();
let authorId: string;
let readerId: string;

async function createWork(
  title: string,
  {
    views = 0,
    daysAgo = 0,
    minute = 0,
    chapters = 1,
    ageRating = "GENERAL" as AgeRating,
    stage = "ONGOING" as WorkStage,
    type = "NOVEL" as WorkType,
  } = {},
) {
  const publishedAt = new Date(now.getTime() + minute * 60_000);
  const work = await db.work.create({
    data: {
      authorId,
      title,
      slug: slugify(title),
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      stage,
      type,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt,
      chapters: {
        create: Array.from({ length: chapters }, (_, i) => ({
          number: i + 1,
          title: "",
          status: "PUBLISHED" as const,
          publishedAt,
        })),
      },
      ...(views > 0 && {
        viewDays: {
          create: {
            day: new Date(
              turkeyDate(new Date(now.getTime() - daysAgo * 86_400_000)),
            ),
            count: views,
          },
        },
      }),
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  await refreshListings([work.id]);
  return { id: work.id, chapters: work.chapters.map(({ id }) => id) };
}

const titles = (works: { title: string }[]) => works.map(({ title }) => title);

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  revalidateTag.mockClear();
  const [author, reader] = await db.user.createManyAndReturn({
    data: ["yazar", "okur_1"].map((username) => ({
      name: username,
      email: `${username}@example.com`,
      username,
    })),
    select: { id: true },
  });
  authorId = author?.id ?? "";
  readerId = reader?.id ?? "";
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("ortak raflar", () => {
  it("haftanın popülerlerini görüntülenmeye göre sıralar, eskiyi saymaz", async () => {
    await createWork("Az", { views: 2 });
    await createWork("Çok", { views: 9, daysAgo: 6 });
    await createWork("Geçen hafta", { views: 100, daysAgo: 8 });
    await createWork("Hiç");
    // İki eserle sıralama rafı açılmaz.
    expect((await getShelves()).popular).toEqual([]);
    await createWork("Orta", { views: 5 });
    expect(titles((await getShelves()).popular)).toEqual(["Çok", "Orta", "Az"]);
  });

  it("yeni eserleri ve tamamlananları ayırır", async () => {
    await createWork("Bir", { minute: 1, stage: "COMPLETED", views: 1 });
    await createWork("İki", { minute: 2, stage: "COMPLETED" });
    await createWork("Üç", { minute: 3, stage: "HIATUS" });
    expect((await getShelves()).completed).toEqual([]);
    await createWork("Dört", { minute: 4, stage: "COMPLETED" });
    const { newest, completed } = await getShelves();
    expect(titles(newest)).toEqual(["Dört", "Üç", "İki", "Bir"]);
    expect(titles(completed)).toEqual(["Bir", "Dört", "İki"]);
  });

  it("görsel biçimlerin rafı yalnızca kendi biçimini, en az üç eserle gösterir", async () => {
    await createWork("Roman", { minute: 5 });
    for (const [index, title] of ["Bir", "İki"].entries()) {
      await createWork(title, { type: "WEBTOON", minute: index });
    }
    await createWork("Tomar", { type: "MANHUA" });
    const shelf = async (type: string) =>
      (await getShelves()).visual.find((item) => item.type === type)?.works ??
      [];
    expect(await shelf("WEBTOON")).toEqual([]);
    await createWork("Üç", { type: "WEBTOON", minute: 3 });
    expect(titles(await shelf("WEBTOON"))).toEqual(["Üç", "İki", "Bir"]);
    expect(await shelf("MANHUA")).toEqual([]);
    expect((await getShelves()).visual.map(({ type }) => type)).toEqual([
      "WEBTOON",
      "MANHUA",
      "MANGA",
    ]);
  });

  it("18 yaş üstünü, yayından kalkanı ve kapalı hesabın eserini göstermez", async () => {
    const adult = await createWork("Yetişkin", { ageRating: "AGE_18" });
    const work = await createWork("Açık");
    const pick = (id: string) => setEditorPick(readerId, id, true);
    expect((await pick(adult.id)).error?.status).toBe(404);
    expect((await pick(work.id)).error).toBeNull();
    let shelves = await getShelves();
    expect(titles(shelves.newest)).toEqual(["Açık"]);
    expect(titles(shelves.picks)).toEqual(["Açık"]);

    // Seçildikten sonra yaş sınıfı yükselen eser de kaybolur.
    await db.work.update({
      where: { id: work.id },
      data: { ageRating: "AGE_18" },
    });
    expect((await getShelves()).picks).toEqual([]);
    await db.work.update({
      where: { id: work.id },
      data: { ageRating: "GENERAL" },
    });
    await db.user.update({
      where: { id: authorId },
      data: { deletedAt: now },
    });
    shelves = await getShelves();
    expect(shelves.newest).toEqual([]);
    expect(shelves.picks).toEqual([]);
  });

  it("editör seçimi son eklenenle başlar ve çıkarılabilir", async () => {
    const [a, b] = [await createWork("A"), await createWork("B")];
    await setEditorPick(readerId, b.id, true);
    await setEditorPick(readerId, a.id, true);
    await setEditorPick(readerId, a.id, true);
    expect(titles((await getShelves()).picks)).toEqual(["A", "B"]);
    await setEditorPick(readerId, a.id, false);
    expect(titles((await getShelves()).picks)).toEqual(["B"]);
    // Seçen hesap kapansa da seçim kalır. Hesap kapatma kaydı silmez
    // (denetim kaydı seçeni gösterir), işaretler.
    await db.user.update({
      where: { id: readerId },
      data: { deletedAt: new Date() },
    });
    expect(titles((await getShelves()).picks)).toEqual(["B"]);
  });

  it("eser, hesap veya seçim değişince raflar hemen tazelenir", async () => {
    const { id } = await createWork("A");
    const expired = () =>
      revalidateTag.mock.calls.filter(([tag]) => tag === "shelves").length;
    await expireWorks({ id });
    expireAuthor(authorId);
    await setEditorPick(readerId, id, true);
    expect(expired()).toBe(3);
    expect(revalidateTag).toHaveBeenLastCalledWith("shelves", { expire: 0 });
  });
});

describe("devam et rafı", () => {
  it("biteni ve 18 yaş üstünü atlar, biten bölümden sonrakine götürür", async () => {
    const read = async (
      work: { id: string; chapters: string[] },
      position: number,
    ) =>
      db.readingProgress.create({
        data: {
          userId: readerId,
          workId: work.id,
          chapterId: work.chapters[0] ?? "",
          position,
        },
      });
    await read(await createWork("Bitti"), 1000);
    await read(await createWork("Yetişkin", { ageRating: "AGE_18" }), 300);
    const half = await createWork("Yarım");
    await read(half, 400);
    const waiting = await createWork("Sırada", { chapters: 2 });
    await read(waiting, 1000);

    const shelf = await getContinueShelf(readerId);
    expect(shelf).toMatchObject([
      { title: "Sırada", chapterId: waiting.chapters[1] },
      { title: "Yarım", chapterId: half.chapters[0], percent: 40 },
    ]);
    expect(await getContinueShelf(authorId)).toEqual([]);
  });
});
