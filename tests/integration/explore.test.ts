import { createRequire } from "node:module";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating, WorkStage, WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { exploreSchema } from "@/lib/validators/explore";
import { slugify } from "@/lib/slug";
import { setChapterStatus } from "@/server/chapters";
import { exploreWorks } from "@/server/explore";
import { refreshAllListings, refreshListings } from "@/server/listings";
import { updateProfile } from "@/server/profile";
import { countView, flushViews } from "@/server/views";
import { updateWork } from "@/server/works";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();
let authorId: string;

interface Options {
  synopsis?: string;
  tags?: string[];
  genre?: string;
  ageRating?: AgeRating;
  stage?: WorkStage;
  type?: WorkType;
  status?: "PUBLISHED" | "DRAFT";
  chapters?: number;
  minute?: number;
}

async function createWork(title: string, options: Options = {}) {
  const { tags = [], chapters = 1, minute = 0 } = options;
  const publishedAt = new Date(now.getTime() + minute * 60_000);
  const work = await db.work.create({
    data: {
      authorId,
      title,
      slug: slugify(title),
      synopsis: options.synopsis ?? "",
      genreSlug: options.genre ?? "dram",
      ageRating: options.ageRating ?? "GENERAL",
      stage: options.stage,
      type: options.type,
      status: options.status ?? "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt,
      tags: {
        create: tags.map((name, position) => ({
          position,
          tag: {
            connectOrCreate: {
              where: { slug: name },
              create: { slug: name, name },
            },
          },
        })),
      },
      chapters: {
        create: Array.from({ length: chapters }, (_, i) => ({
          number: i + 1,
          title: "",
          wordCount: 5,
          status: "PUBLISHED" as const,
          publishedAt,
        })),
      },
    },
    include: { chapters: true },
  });
  await refreshListings([work.id]);
  return { id: work.id, chapter: work.chapters[0]?.id ?? "" };
}

const explore = (query: Record<string, string> = {}, user = null as never) =>
  exploreWorks(user, exploreSchema.parse(query));
const titles = async (query: Record<string, string> = {}) =>
  (await explore(query)).items.map(({ title }) => title);

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  const author = await db.user.create({
    data: { name: "Çağla Işık", email: "y@example.com", username: "kuzey_y" },
  });
  authorId = author.id;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("filtreler", () => {
  it("taslağı ve yaşı onaysıza 18 yaş üstünü hiçbir filtreyle göstermez", async () => {
    await createWork("Açık");
    await createWork("Taslak", { status: "DRAFT" });
    await createWork("Yetişkin", { ageRating: "AGE_18" });
    expect(await titles()).toEqual(["Açık"]);
    expect(await titles({ yas: "AGE_18" })).toEqual([]);
    expect(await titles({ q: "yetişkin" })).toEqual([]);
    const adult = await exploreWorks(
      { adultConfirmedAt: now },
      exploreSchema.parse({ yas: "AGE_18" }),
    );
    expect(adult.items.map(({ title }) => title)).toEqual(["Yetişkin"]);
  });

  it("tür, etiket, durum ve bölüm sayısını birlikte uygular", async () => {
    await createWork("Bir", {
      genre: "fantastik",
      tags: ["deniz"],
      stage: "COMPLETED",
      chapters: 10,
    });
    await createWork("İki", { genre: "fantastik", chapters: 9 });
    await createWork("Üç", { tags: ["deniz"], stage: "HIATUS" });
    expect(await titles({ tur: "fantastik", sirala: "yeni" })).toHaveLength(2);
    expect(await titles({ bolum: "10" })).toEqual(["Bir"]);
    expect(await titles({ etiket: "deniz", durum: "HIATUS" })).toEqual(["Üç"]);
    expect(
      await titles({ etiket: "deniz", tur: "fantastik", bolum: "10" }),
    ).toEqual(["Bir"]);
  });

  it("biçime göre süzer, bozuk biçimi yok sayar, kartta biçim gelir", async () => {
    await createWork("Roman", { minute: 1 });
    await createWork("Şerit", { type: "WEBTOON", minute: 2 });
    await createWork("Tomar", { type: "MANHUA", genre: "fantastik" });
    expect(await titles({ bicim: "WEBTOON" })).toEqual(["Şerit"]);
    expect(await titles({ bicim: "MANHUA", tur: "fantastik" })).toEqual([
      "Tomar",
    ]);
    expect(await titles({ bicim: "MANGA" })).toEqual([]);
    expect(await titles({ bicim: "çizgi", sirala: "yeni" })).toEqual([
      "Şerit",
      "Roman",
      "Tomar",
    ]);
    const { items } = await explore({ bicim: "WEBTOON" });
    expect(items[0]?.type).toBe("WEBTOON");
  });

  it("bölüm geri çekilince sayı ve liste hemen değişir", async () => {
    const { chapter } = await createWork("Bir", { chapters: 5 });
    expect(await titles({ bolum: "5" })).toEqual(["Bir"]);
    await setChapterStatus(authorId, chapter, { status: "DRAFT" });
    expect(await titles({ bolum: "5" })).toEqual([]);
    expect((await explore()).items[0]?.chapterCount).toBe(4);
  });
});

describe("arama", () => {
  it("Türkçe harf, büyüklük ve sıra farkını görmez; ad, etiket, yazar ve özette arar", async () => {
    await createWork("Işığın Gölgesi", { tags: ["kayip-sehir"] });
    await createWork("Başka", { synopsis: "Bir ışık söner." });
    for (const q of ["ISIGIN", "gölgesi ışığın", "golge", "kayıp şehir"]) {
      expect(await titles({ q })).toEqual(["Işığın Gölgesi"]);
    }
    expect(await titles({ q: "söner" })).toEqual(["Başka"]);
    expect(await titles({ q: "cagla" })).toHaveLength(2);
    expect(await titles({ q: "KUZEY_Y" })).toHaveLength(2);
    expect(await titles({ q: "%" })).toEqual([]);
  });

  it("adı uyanı özeti uyandan önce getirir, sayfalar arasında bozulmaz", async () => {
    for (let i = 0; i < 26; i++) {
      await createWork(`Ad ${i} ejder`, { minute: i });
    }
    // Daha yeni, ama yalnızca özetinde geçiyor.
    await createWork("Yeni", { synopsis: "ejder", minute: 100 });
    await createWork("Daha yeni", { synopsis: "ejder", minute: 101 });
    const seen: string[] = [];
    let imlec: string | undefined;
    do {
      const page = await explore({
        q: "ejder",
        sirala: "yeni",
        ...(imlec && { imlec }),
      });
      expect(page.count).toBe(28);
      seen.push(...page.items.map(({ title }) => title));
      imlec = page.next;
    } while (imlec);
    expect(seen).toEqual([
      ...Array.from({ length: 26 }, (_, i) => `Ad ${25 - i} ejder`),
      "Daha yeni",
      "Yeni",
    ]);
  });

  it("sonuç yoksa tek harf hatasına izin verir", async () => {
    await createWork("Tuz Haritacısı");
    await createWork("Gece Vapuru");
    const exact = await explore({ q: "haritacı" });
    expect(exact).toMatchObject({ count: 1, isClose: false });
    for (const q of ["hartacı", "haritaxı", "harritacı", "tuz ahritacı"]) {
      const close = await explore({ q });
      expect(close.isClose).toBe(true);
      expect(close.items.map(({ title }) => title)).toEqual(["Tuz Haritacısı"]);
    }
    expect((await explore({ q: "hurutucu" })).count).toBe(0);
  });

  it("eser ve yazar adı değişince eski adla bulunmaz", async () => {
    const { id } = await createWork("Eski Ad");
    await updateWork(authorId, id, {
      title: "Yepyeni",
      genre: "dram",
      synopsis: "",
      tags: [],
      ageRating: "GENERAL",
      stage: "COMPLETED",
      warnings: [],
    });
    await updateProfile(authorId, { name: "Zeynep", bio: "", links: [] });
    expect(await titles({ q: "eski" })).toEqual([]);
    expect(await titles({ q: "çağla" })).toEqual([]);
    expect(await titles({ q: "yepyeni zeynep", durum: "COMPLETED" })).toEqual([
      "Yepyeni",
    ]);
  });
});

describe("sıralama", () => {
  it("popülerlik son 30 günün görüntülenmesidir", async () => {
    const [a, b] = [
      await createWork("Eski gözde"),
      await createWork("Yeni gözde"),
    ];
    await db.workViewDay.create({
      data: {
        workId: a.id,
        day: new Date(now.getTime() - 40 * 86_400_000),
        count: 1000,
      },
    });
    for (const ip of ["1.1.1.1", "2.2.2.2"]) {
      await countView(
        null,
        b.chapter,
        new Headers({ "x-forwarded-for": ip, "user-agent": "Firefox" }),
      );
    }
    await flushViews();
    await refreshAllListings(now);
    expect(await titles()).toEqual(["Yeni gözde", "Eski gözde"]);
    expect(
      await db.workListing.findUniqueOrThrow({ where: { workId: b.id } }),
    ).toMatchObject({ popularity: 2 });
    // Değişen bir şey yoksa yazılmaz.
    expect(await refreshAllListings(now)).toBe(0);
  });

  it("puanda az oylu 5,0 çok oylu 4,8'i geçmez, puansız sona kalır", async () => {
    const users = await db.user.createManyAndReturn({
      data: Array.from({ length: 30 }, (_, i) => ({
        name: "Okur",
        email: `o${i}@example.com`,
      })),
      select: { id: true },
    });
    const rate = async (title: string, scores: number[]) => {
      const { id } = await createWork(title);
      await db.rating.createMany({
        data: scores.map((score, i) => ({
          workId: id,
          userId: users[i]?.id ?? "",
          score,
        })),
      });
      await refreshListings([id]);
    };
    await rate("İki oy", [5, 5]);
    await rate("Üç oy", [5, 5, 5]);
    await rate(
      "Otuz oy",
      users.map((_, i) => (i < 24 ? 5 : 4)),
    );
    await rate("Kötü", [1, 1, 1, 1]);
    const { items } = await explore({ sirala: "puan" });
    expect(items.map(({ title }) => title)).toEqual([
      "Otuz oy",
      "Üç oy",
      "Kötü",
      "İki oy",
    ]);
    expect(items.map(({ ratingAverage }) => ratingAverage)).toEqual([
      4.8,
      5,
      1,
      null,
    ]);
  });
});

describe("1000 eser", () => {
  it("sorgu p95 süresi 300 ms altındadır, sorgu sayısı eser sayısına bağlı değildir", async () => {
    const tag = await db.tag.create({ data: { slug: "deniz", name: "deniz" } });
    const words = ["kayıp", "gece", "ışık", "demir", "orman", "kral", "sessiz"];
    const pick = (i: number) => words[i % words.length] ?? "";
    const works = await db.work.createManyAndReturn({
      data: Array.from({ length: 1000 }, (_, i) => ({
        authorId,
        title: `${pick(i)} ${pick(i * 3 + 1)} ${i}`,
        slug: `eser-${i}`,
        synopsis: `${pick(i + 2)} bir hikâye. `.repeat(60),
        genreSlug: i % 2 ? "dram" : "fantastik",
        ageRating: "GENERAL" as const,
        status: "PUBLISHED" as const,
        originalConfirmedAt: now,
        publishedAt: new Date(now.getTime() - i * 60_000),
      })),
      select: { id: true },
    });
    await db.workTag.createMany({
      data: works
        .filter((_, i) => i % 3 === 0)
        .map(({ id }) => ({ workId: id, tagId: tag.id, position: 0 })),
    });
    await db.chapter.createMany({
      data: works.flatMap(({ id }, i) =>
        Array.from({ length: (i % 20) + 1 }, (_, n) => ({
          workId: id,
          number: n + 1,
          title: "",
          status: "PUBLISHED" as const,
          publishedAt: now,
        })),
      ),
    });
    expect(await refreshAllListings(now)).toBe(1000);

    const queries: Record<string, string>[] = [
      {},
      { sirala: "yeni" },
      { sirala: "puan", tur: "dram" },
      { etiket: "deniz", bolum: "10" },
      { q: "kayıp gece" },
      { q: "hikaye", sirala: "yeni" },
      { q: "sesiz ormna krall" },
      { q: "bulunmayan kelimeler burada yok" },
    ];
    const times: number[] = [];
    for (let round = 0; round < 10; round++) {
      for (const query of queries) {
        const start = performance.now();
        await explore(query);
        times.push(performance.now() - start);
      }
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)] ?? Infinity;
    console.info(`keşfet p95 ${p95.toFixed(1)} ms`);
    expect(p95).toBeLessThan(300);

    // Prisma'nın kullandığı pg sürücüsüne giden sorgular sayılır.
    const require = createRequire(import.meta.url);
    const pg = createRequire(require.resolve("@prisma/adapter-pg"))("pg") as {
      Client: { prototype: { query: (...args: unknown[]) => unknown } };
    };
    const spy = vi.spyOn(pg.Client.prototype, "query");
    expect((await explore({})).items).toHaveLength(24);
    const many = spy.mock.calls.length;
    spy.mockClear();
    expect(
      (await explore({ q: "7 gece", tur: "dram" })).items.length,
    ).toBeGreaterThan(0);
    expect(many).toBeGreaterThan(0);
    expect(many).toBeLessThanOrEqual(6);
    spy.mockRestore();
  }, 60_000);
});
