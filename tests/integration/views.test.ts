import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/views/route";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { listAuthorWorks } from "@/server/public-works";
import { getStudioStats } from "@/server/studio-stats";
import { countView, flushViews } from "@/server/views";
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

async function createUser(username: string) {
  const { id } = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username },
  });
  return { id, adultConfirmedAt: null };
}

async function createWork(
  slug: string,
  {
    status = "PUBLISHED" as "PUBLISHED" | "DRAFT",
    ageRating = "GENERAL" as AgeRating,
    minute = 0,
  } = {},
) {
  const publishedAt = new Date(now.getTime() + minute * 60_000);
  const work = await db.work.create({
    data: {
      authorId,
      title: slug,
      slug,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status,
      originalConfirmedAt: now,
      publishedAt,
      chapters: {
        create: [
          { number: 1, title: "", status: "PUBLISHED", publishedAt },
          { number: 2, title: "", status: "DRAFT" },
        ],
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  const [first, draft] = work.chapters.map(({ id }) => id);
  return { id: work.id, first: first ?? "", draft: draft ?? "" };
}

const guest = (ip: string, agent = "Mozilla/5.0 Firefox/140") =>
  new Headers({ "x-forwarded-for": ip, "user-agent": agent });
const total = async () =>
  (await db.chapterView.aggregate({ _sum: { count: true } }))._sum.count ?? 0;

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

describe("görüntülenme sayımı", () => {
  it("aynı okuru bölüm başına günde bir kez sayar", async () => {
    const { first } = await createWork("a");
    const ali = await createUser("ali_1");
    for (let i = 0; i < 3; i++) {
      await countView(ali, first, guest("1.1.1.1"));
      await countView(null, first, guest("1.1.1.1"));
      await countView(null, first, guest("2.2.2.2"));
    }
    // Üye başka cihazdan girse de tek kişidir.
    await countView(ali, first, guest("9.9.9.9"));
    expect(await flushViews()).toBe(3);
    expect(await total()).toBe(3);
  });

  it("ertesi gün yeniden sayar", async () => {
    const { first } = await createWork("a");
    await countView(null, first, guest("1.1.1.1"));
    vi.useFakeTimers({
      now: Date.now() + 24 * 60 * 60 * 1000,
      toFake: ["Date"],
    });
    await countView(null, first, guest("1.1.1.1"));
    vi.useRealTimers();
    expect(await flushViews()).toBe(2);
  });

  it("yazarı, botu, taslağı ve okunamayan eseri saymaz", async () => {
    const open = await createWork("a");
    const hidden = await createWork("b", { status: "DRAFT" });
    const adult = await createWork("c", { ageRating: "AGE_18" });
    const author = { id: authorId, adultConfirmedAt: null };
    await countView(author, open.first, guest("1.1.1.1"));
    await countView(null, open.first, guest("1.1.1.1", "Googlebot/2.1"));
    await countView(null, open.draft, guest("1.1.1.1"));
    await countView(null, hidden.first, guest("1.1.1.1"));
    await countView(null, adult.first, guest("1.1.1.1"));
    expect(await flushViews()).toBe(0);
  });

  it("okurun kimliği ve IP'si hiçbir yerde açık durmaz, iz bir günde silinir", async () => {
    const { first } = await createWork("a");
    const ali = await createUser("ali_1");
    await countView(ali, first, guest("1.2.3.4"));
    await countView(null, first, guest("1.2.3.4"));
    const keys = await redis.keys("*");
    expect(keys.join()).not.toMatch(/1\.2\.3\.4/);
    expect(keys.join()).not.toContain(ali.id);
    for (const key of keys.filter((k) => k.startsWith("views:seen"))) {
      expect(await redis.ttl(key)).toBeGreaterThan(0);
      expect(await redis.ttl(key)).toBeLessThanOrEqual(24 * 60 * 60);
    }
  });

  it("veritabanına yazılamazsa sayılar kaybolmaz ve iki kez yazılmaz", async () => {
    const { first } = await createWork("a");
    await countView(null, first, guest("1.1.1.1"));
    const spy = vi
      .spyOn(db, "$transaction")
      .mockRejectedValueOnce(new Error("bağlantı yok"));
    await expect(flushViews()).rejects.toThrow("bağlantı yok");
    spy.mockRestore();
    await countView(null, first, guest("2.2.2.2"));
    const results = await Promise.all([flushViews(), flushViews()]);
    expect(results.reduce((a, b) => a + b)).toBe(1);
    await flushViews();
    await flushViews();
    expect(await total()).toBe(2);
  });

  it("sayım bölümün düzenlenme zamanını değiştirmez", async () => {
    const { first } = await createWork("a");
    const read = () => db.chapter.findUniqueOrThrow({ where: { id: first } });
    const before = await read();
    await countView(null, first, guest("1.1.1.1"));
    await flushViews();
    expect((await read()).updatedAt).toEqual(before.updatedAt);
  });

  it("uç misafire açıktır, başka siteden ve bozuk istek geçmez", async () => {
    const { first } = await createWork("a");
    const post = (body: string, origin: string) =>
      POST(
        new Request("http://localhost:3000/api/views", {
          method: "POST",
          headers: { "content-length": String(body.length), origin },
          body,
        }),
      );
    const site = "http://localhost:3000";
    const json = JSON.stringify({ chapterId: first });
    expect((await post(json, site)).status).toBe(200);
    expect((await post(json, "https://kotu.example")).status).toBe(403);
    expect((await post('{"chapterId":"x"}', site)).status).toBe(400);
    expect(await flushViews()).toBe(1);
  });
});

describe("stüdyo özeti", () => {
  it("yalnızca kendi eserlerini toplar", async () => {
    const [a, b] = [await createWork("a"), await createWork("b")];
    const ali = await createUser("ali_1");
    await db.libraryItem.createMany({
      data: [
        { userId: ali.id, workId: a.id },
        { userId: authorId, workId: a.id },
      ],
    });
    await countView(null, a.first, guest("1.1.1.1"));
    await countView(null, b.first, guest("1.1.1.1"));
    await countView(null, b.first, guest("2.2.2.2"));
    await flushViews();
    expect(await getStudioStats(authorId)).toEqual({
      works: 2,
      chapters: 2,
      views: 3,
      readers: 1,
    });
    expect(await getStudioStats(authorId, b.id)).toMatchObject({
      works: 1,
      views: 2,
      readers: 0,
    });
    // Başkasının eser kimliğiyle sayı alınamaz.
    expect(await getStudioStats(ali.id, a.id)).toEqual({
      works: 0,
      chapters: 0,
      views: 0,
      readers: 0,
    });
  });
});

describe("yazarın eserleri", () => {
  it("taslağı ve 18 yaş üstünü gizler, sayfalar", async () => {
    for (let i = 0; i < 25; i++) await createWork(`e-${i}`, { minute: i });
    await createWork("taslak", { status: "DRAFT", minute: 50 });
    await createWork("yetiskin", { ageRating: "AGE_18", minute: 51 });

    const first = await listAuthorWorks(authorId, false);
    expect(first.items).toHaveLength(24);
    expect(first.items[0]).toMatchObject({
      slug: "e-24",
      _count: { chapters: 1 },
    });
    const second = await listAuthorWorks(authorId, false, first.nextCursor);
    expect(second.items.map(({ slug }) => slug)).toEqual(["e-0"]);
    expect(second.nextCursor).toBeUndefined();
    const adult = await listAuthorWorks(authorId, true);
    expect(adult.items[0]?.slug).toBe("yetiskin");
  });
});
