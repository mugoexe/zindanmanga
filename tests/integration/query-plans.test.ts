import { createRequire } from "node:module";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { exploreSchema } from "@/lib/validators/explore";
import { listComments } from "@/server/comments";
import { exploreWorks } from "@/server/explore";
import { listContinue, listLibrary } from "@/server/library";
import { refreshAllListings } from "@/server/listings";
import { listNotifications } from "@/server/notifications";
import {
  getPublicChapter,
  getPublicWork,
  listAuthorWorks,
  listPublicChapters,
} from "@/server/public-works";
import { listOwnChapters } from "@/server/chapters";
import { listReviews } from "@/server/ratings";
import { listOwnWorks } from "@/server/works";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

// Faz 9 Blok A: sık okunan yollar büyük tabloları baştan sona taramaz.
// Gerçek sunucu fonksiyonlarının gönderdiği SQL yakalanır, aynı
// parametrelerle EXPLAIN edilir; büyük tabloda "Seq Scan" çıkarsa test
// düşer. Sıralı tarama kapatılır: planlayıcı yine de tarıyorsa o sorgu için
// kullanılabilir dizin yoktur, veri boyutundan bağımsız. (Ham SQL yalnızca
// bu denetimde, uygulama kodunda yok.) Ana sayfa rafları burada yok: arka
// planda hesaplanıp 5 dakika önbellekte durur.

const require = createRequire(import.meta.url);
type Query = { text: string; values?: unknown[] };
type PgClient = {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(q: Query): Promise<{ rows: Record<string, unknown>[] }>;
};
const pg = createRequire(require.resolve("@prisma/adapter-pg"))("pg") as {
  Client: (new (o: { connectionString?: string }) => PgClient) & {
    prototype: { query: (...args: unknown[]) => unknown };
  };
};

const SIZE = 3000;
/** Bu satır sayısının üstündeki tablo büyük sayılır. */
const LARGE = 1000;
/** Bir sayfa için tek düğümde okunabilecek en çok satır. */
const READ_MAX = 2500;
const now = new Date();

/** Her esere harflerden benzersiz bir sözcük: aramanın seçici olduğu durum. */
function word(i: number): string {
  let out = "";
  for (let n = i + 26 ** 3; n > 0; n = Math.floor(n / 26))
    out = String.fromCharCode(97 + (n % 26)) + out;
  return out;
}

async function capture(run: () => Promise<unknown>): Promise<Query[]> {
  const spy = vi.spyOn(pg.Client.prototype, "query");
  try {
    await run();
    return spy.mock.calls.flatMap(([first, values]) => {
      const query =
        typeof first === "string"
          ? { text: first, values: values as unknown[] | undefined }
          : (first as Query);
      return /^\s*(SELECT|WITH)\b/i.test(query.text) ? [query] : [];
    });
  } finally {
    spy.mockRestore();
  }
}

type PlanNode = {
  "Node Type": string;
  "Relation Name"?: string;
  "Actual Rows"?: number;
  "Actual Loops"?: number;
  "Rows Removed by Filter"?: number;
  "Rows Removed by Index Recheck"?: number;
  Plans?: PlanNode[];
};

/** Büyük tabloyu tarayan ya da ondan çok satır okuyan düğümler. */
function heavyScans(node: PlanNode, large: Set<string>): string[] {
  const table = node["Relation Name"];
  const read =
    ((node["Actual Rows"] ?? 0) +
      (node["Rows Removed by Filter"] ?? 0) +
      (node["Rows Removed by Index Recheck"] ?? 0)) *
    (node["Actual Loops"] ?? 1);
  const own =
    table && large.has(table)
      ? node["Node Type"] === "Seq Scan"
        ? [`${table} (sıralı tarama)`]
        : read > READ_MAX
          ? [`${table} (${read} satır)`]
          : []
      : [];
  return [
    ...own,
    ...(node.Plans ?? []).flatMap((child) => heavyScans(child, large)),
  ];
}

async function seed() {
  await resetDatabase();
  await redis.flushdb();
  const users = await db.user.createManyAndReturn({
    data: Array.from({ length: SIZE }, (_, i) => ({
      name: `Kişi ${i}`,
      email: `k${i}@example.com`,
      username: `k_${i}`,
    })),
    select: { id: true },
  });
  const works = await db.work.createManyAndReturn({
    data: users.map((user, i) => ({
      authorId: users[i % 300]!.id,
      title: `Eser ${word(i)}`,
      slug: `eser-${i}`,
      synopsis: `Özet ${i}`,
      genreSlug: i % 2 ? "dram" : "fantastik",
      ageRating: "GENERAL" as const,
      status: "PUBLISHED" as const,
      originalConfirmedAt: now,
      publishedAt: new Date(now.getTime() - i * 60_000),
    })),
    select: { id: true, slug: true, authorId: true },
  });
  const chapters = await db.chapter.createManyAndReturn({
    data: works.flatMap((work) =>
      [1, 2, 3].map((number) => ({
        workId: work.id,
        number,
        title: `Bölüm ${number}`,
        status: "PUBLISHED" as const,
        publishedAt: now,
      })),
    ),
    select: { id: true, workId: true },
  });
  await db.chapterText.createMany({
    data: chapters.map(({ id }) => ({ chapterId: id, content: "Metin" })),
  });
  await db.comment.createMany({
    data: Array.from({ length: SIZE * 3 }, (_, i) => ({
      workId: works[i % SIZE]!.id,
      userId: users[(i * 7) % SIZE]!.id,
      body: `Yorum ${i}`,
    })),
  });
  await db.rating.createMany({
    data: users.map((user, i) => ({
      workId: works[(i * 13) % SIZE]!.id,
      userId: user.id,
      score: 4,
      review: "İyi",
    })),
  });
  await db.libraryItem.createMany({
    data: users.map((user, i) => ({ userId: user.id, workId: works[i]!.id })),
  });
  await db.readingProgress.createMany({
    data: users.map((user, i) => ({
      userId: user.id,
      workId: works[i]!.id,
      chapterId: chapters[i * 3]!.id,
      position: 100,
    })),
  });
  await db.notification.createMany({
    data: Array.from({ length: SIZE * 3 }, (_, i) => ({
      userId: users[i % SIZE]!.id,
      type: "NEW_CHAPTER" as const,
      key: `c:${i}`,
      workId: works[i % SIZE]!.id,
      chapterId: chapters[i % chapters.length]!.id,
    })),
  });
  await refreshAllListings(now);

  const work = works[1500]!;
  const chapter = chapters[1500 * 3]!;
  const viewer = { id: users[1500]!.id, adultConfirmedAt: null };
  return {
    explore: () => exploreWorks(null, exploreSchema.parse({})),
    exploreGenre: () =>
      exploreWorks(null, exploreSchema.parse({ tur: "dram" })),
    exploreSearch: () =>
      exploreWorks(null, exploreSchema.parse({ q: word(1500) })),
    authorWorks: () => listAuthorWorks(work.authorId, false),
    ownWorks: () => listOwnWorks(work.authorId),
    ownChapters: () => listOwnChapters(work.authorId, work.id),
    work: () => getPublicWork(work.slug),
    chapters: () => listPublicChapters(work.slug, false),
    chapter: () => getPublicChapter(work.slug, chapter.id),
    comments: () =>
      listComments(
        { workId: work.id, chapterId: null, authorId: work.authorId },
        viewer.id,
      ),
    reviews: () => listReviews(work.id, viewer.id),
    library: () => listLibrary(viewer),
    reading: () => listContinue(viewer),
    notifications: () => listNotifications(viewer),
  };
}

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("sorgu planları", () => {
  it("her yabancı anahtarın başında dizin var", async () => {
    // Silme ve birleştirmede alt tablo dizinsizse baştan sona taranır.
    const rows = await db.$queryRaw<{ name: string }[]>`
      SELECT c.conname AS name FROM pg_constraint c
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey)
      ORDER BY 1`;
    expect(rows.map((row) => row.name)).toEqual([]);
  });

  it("sık okunan yollar büyük tabloda sıralı tarama yapmaz", async () => {
    const paths = await seed();
    const client = new pg.Client({
      connectionString: process.env.DATABASE_URL,
    });
    await client.connect();
    try {
      // VACUUM, GIN dizinlerinin bekleme listesini boşaltır (canlıda
      // autovacuum yapar); yoksa trigram araması pahalı görünür.
      await client.query({ text: "VACUUM ANALYZE" });
      await client.query({ text: "SET enable_seqscan = off" });
      const { rows } = await client.query({
        text: `SELECT relname FROM pg_class
               WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace
                 AND reltuples > ${LARGE}`,
      });
      const large = new Set(rows.map((row) => String(row.relname)));
      expect(large.size).toBeGreaterThan(5);

      const found: string[] = [];
      for (const [name, run] of Object.entries(paths)) {
        await redis.flushdb();
        for (const query of await capture(run)) {
          const plan = await client.query({
            text: `EXPLAIN (ANALYZE, FORMAT JSON) ${query.text}`,
            values: query.values,
          });
          const [root] = plan.rows[0]!["QUERY PLAN"] as [{ Plan: PlanNode }];
          for (const table of heavyScans(root.Plan, large)) {
            found.push(`${name}: ${table}`);
            if (process.env.PLAN_DEBUG)
              console.info(name, table, JSON.stringify(root.Plan));
          }
        }
      }
      expect([...new Set(found)]).toEqual([]);
    } finally {
      await client.end();
    }
  }, 180_000);
});
