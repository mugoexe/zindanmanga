import { createRequire } from "node:module";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { exploreSchema } from "@/lib/validators/explore";
import { listComments } from "@/server/comments";
import { exploreWorks } from "@/server/explore";
import { listContinue, listLibrary } from "@/server/library";
import { refreshAllListings } from "@/server/listings";
import { listQueue, report } from "@/server/moderation";
import { listNotifications } from "@/server/notifications";
import { listReviews } from "@/server/ratings";
import { getShelves } from "@/server/shelves";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

// Faz 3 kabul ölçütü: listeler N+1 sorgu yapmaz. Satır sayısı 2'den 20'ye
// çıkınca veritabanına giden sorgu sayısı değişmemeli.

const require = createRequire(import.meta.url);
const pg = createRequire(require.resolve("@prisma/adapter-pg"))("pg") as {
  Client: { prototype: { query: (...args: unknown[]) => unknown } };
};

async function countQueries(run: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await run();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

const now = new Date();

/** `size` eser, her birinde yorum, yanıt, puan, okuma, bildirim ve şikâyet. */
async function seed(size: number) {
  await resetDatabase();
  await redis.flushdb();
  const [author, reader] = await db.user.createManyAndReturn({
    data: ["yazar", "okur_1"].map((username) => ({
      name: username,
      email: `${username}@example.com`,
      username,
    })),
  });
  if (!author || !reader) throw new Error("kullanıcı yok");
  const readers = await db.user.createManyAndReturn({
    data: Array.from({ length: size }, (_, i) => ({
      name: `Okur ${i}`,
      email: `o${i}@example.com`,
      username: `o_${i}`,
    })),
  });
  const works = [];
  for (let i = 0; i < size; i++) {
    works.push(
      await db.work.create({
        data: {
          authorId: author.id,
          title: `Eser ${i}`,
          slug: `eser-${i}`,
          synopsis: "",
          genreSlug: "dram",
          ageRating: "GENERAL",
          stage: "COMPLETED",
          status: "PUBLISHED",
          originalConfirmedAt: now,
          publishedAt: now,
          chapters: {
            create: [1, 2].map((number) => ({
              number,
              title: "",
              status: "PUBLISHED" as const,
              publishedAt: now,
            })),
          },
          viewDays: { create: { day: now, count: i + 1 } },
        },
        include: { chapters: true },
      }),
    );
  }
  const first = works[0];
  if (!first) throw new Error("eser yok");
  for (const [i, work] of works.entries()) {
    const commenter = readers[i];
    if (!commenter) continue;
    const root = await db.comment.create({
      data: { workId: first.id, userId: commenter.id, body: `Yorum ${i}` },
    });
    await db.comment.create({
      data: {
        workId: first.id,
        userId: reader.id,
        parentId: root.id,
        body: "Yanıt",
      },
    });
    await db.reaction.create({
      data: { commentId: root.id, userId: reader.id },
    });
    await db.rating.create({
      data: { workId: first.id, userId: commenter.id, score: 4, review: "İyi" },
    });
    const chapter = work.chapters[0];
    if (!chapter) continue;
    await db.libraryItem.create({
      data: { userId: reader.id, workId: work.id },
    });
    await db.readingProgress.create({
      data: {
        userId: reader.id,
        workId: work.id,
        chapterId: chapter.id,
        position: 300,
      },
    });
    await db.notification.create({
      data: {
        userId: reader.id,
        type: "NEW_CHAPTER",
        key: `c:${chapter.id}`,
        workId: work.id,
        chapterId: chapter.id,
      },
    });
    await report(
      { id: commenter.id, adultConfirmedAt: null },
      { type: "WORK", id: work.id },
      { reason: "SPAM", details: "" },
    );
  }
  await refreshAllListings(now);
  const viewer = { id: reader.id, adultConfirmedAt: null };
  return {
    comments: () =>
      listComments(
        { workId: first.id, chapterId: null, authorId: author.id },
        reader.id,
      ),
    reviews: () => listReviews(first.id, reader.id),
    explore: () => exploreWorks(null, exploreSchema.parse({ q: "eser" })),
    shelves: () => getShelves(),
    library: () => listLibrary(viewer),
    reading: () => listContinue(viewer),
    notifications: () => listNotifications(viewer),
    queue: () => listQueue(),
  };
}

beforeEach(async () => {
  await redis.flushdb();
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("sorgu sayısı", () => {
  it("liste uzayınca artmaz", async () => {
    const counts = async (size: number) => {
      const lists = await seed(size);
      const result: Record<string, number> = {};
      for (const [name, run] of Object.entries(lists)) {
        result[name] = await countQueries(run);
      }
      return result;
    };
    const small = await counts(2);
    const large = await counts(20);
    console.info("sorgu sayıları", JSON.stringify(small));
    expect(large).toEqual(small);
    // Ana sayfanın yedi rafı tek seferde ve önbellekten verilir.
    for (const [name, count] of Object.entries(small))
      expect(count).toBeLessThanOrEqual(name === "shelves" ? 18 : 15);
  }, 60_000);
});
