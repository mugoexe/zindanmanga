import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  answerAge,
  getContinueChapter,
  getPosition,
  openWork,
  saveProgress,
} from "@/server/reading";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
const current = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () =>
    current.id
      ? (await import("@/lib/db")).db.user.findUnique({
          where: { id: current.id },
        })
      : null,
}));

const SLUG = "isik-kulesi";
const ADULT = "1990-05-01";
const MINOR = `${new Date().getFullYear() - 10}-05-01`;
let readerId: string;

async function createWork(slug: string, ageRating: AgeRating = "GENERAL") {
  const now = new Date();
  const author = await db.user.create({
    data: { name: "A", email: `${slug}@example.com`, username: "yazar" },
  });
  return db.work.create({
    data: {
      authorId: author.id,
      title: "Gizli Ad",
      slug,
      synopsis: "Özet",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: [1, 2, 3].map((number) => ({
          number,
          title: "",
          ...(number < 3 && { status: "PUBLISHED", publishedAt: now }),
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
}

const reader = () => db.user.findUniqueOrThrow({ where: { id: readerId } });
const save = async (chapterId: string | undefined, position: number) =>
  saveProgress(await reader(), { chapterId: chapterId ?? "", position });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  const user = await db.user.create({
    data: { name: "Okur", email: "okur@example.com", username: "okur" },
  });
  readerId = user.id;
  current.id = null;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("yaş kapısı", () => {
  beforeEach(async () => {
    await createWork(SLUG, "AGE_18");
  });

  it("misafire ve cevap vermemiş hesaba kapalıdır, eser adını vermez", async () => {
    const guest = await openWork(SLUG);
    expect(guest).toEqual({ work: null, gate: "signIn", canSeeAdult: false });
    current.id = readerId;
    const member = await openWork(SLUG);
    expect(member).toEqual({ work: null, gate: "ask", canSeeAdult: false });
  });

  it("yaşı tutana açılır, doğum tarihi saklanmaz", async () => {
    current.id = readerId;
    await answerAge(readerId, ADULT);
    expect(await openWork(SLUG)).toMatchObject({
      work: { title: "Gizli Ad" },
      gate: null,
      canSeeAdult: true,
    });
    expect(JSON.stringify(await reader())).not.toContain(ADULT);
  });

  it("küçük olduğunu söyleyen tarihi değiştirip geçemez", async () => {
    current.id = readerId;
    await answerAge(readerId, MINOR);
    await answerAge(readerId, ADULT);
    expect(await openWork(SLUG)).toMatchObject({
      work: null,
      gate: "rejected",
    });
    expect((await reader()).adultConfirmedAt).toBeNull();
  });

  it("onaysız hesap bölüm kimliğiyle ilerleme de yazamaz", async () => {
    const chapter = await db.chapter.findFirstOrThrow({ where: { number: 1 } });
    expect((await save(chapter.id, 10)).error?.status).toBe(404);
    await answerAge(readerId, ADULT);
    expect((await save(chapter.id, 10)).error).toBeNull();
  });
});

describe("kalınan yer", () => {
  it("eser başına tek kayıt tutar, biten bölümden sonrakine geçer", async () => {
    const { chapters } = await createWork(SLUG);
    const [first, second, draft] = chapters;
    expect(await getContinueChapter(readerId, SLUG)).toBeNull();

    await save(first?.id, 400);
    expect(await getPosition(readerId, first?.id ?? "")).toBe(400);
    expect(await getContinueChapter(readerId, SLUG)).toMatchObject({
      number: 1,
    });
    await save(first?.id, 1000);
    expect(await getContinueChapter(readerId, SLUG)).toMatchObject({
      number: 2,
    });
    // Üçüncü bölüm taslak: son yayındaki bölümde kalır.
    await save(second?.id, 1000);
    expect(await getContinueChapter(readerId, SLUG)).toMatchObject({
      number: 2,
    });
    expect(await getPosition(readerId, first?.id ?? "")).toBe(0);
    expect(await db.readingProgress.count()).toBe(1);

    expect((await save(draft?.id, 5)).error?.status).toBe(404);
  });

  it("yayından kalkan bölüme götürmez, başkasının yerini karıştırmaz", async () => {
    const { chapters, authorId } = await createWork(SLUG);
    const id = chapters[0]?.id ?? "";
    await save(id, 300);
    expect(await getPosition(authorId, id)).toBe(0);
    await db.chapter.update({ where: { id }, data: { status: "DRAFT" } });
    expect(await getContinueChapter(readerId, SLUG)).toBeNull();
  });

  it("çok sık kayıt sınırlanır", async () => {
    const { chapters } = await createWork(SLUG);
    const results = [];
    for (let i = 0; i < 121; i++) results.push(await save(chapters[0]?.id, i));
    expect(results[119]?.error).toBeNull();
    expect(results[120]?.error?.status).toBe(429);
  });
});
