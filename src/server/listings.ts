import { UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { turkeyDate } from "@/lib/format-date";
import { log } from "@/lib/log";
import { foldText } from "@/lib/search";
import { publicChapter } from "@/server/visibility";

// Keşfet sayfasının hazır değerleri. Eser, bölüm veya puan değişince o eserinki
// yenilenir. Worker saatte bir hepsini baştan hesaplar: popülerlik günle
// değişir, arada kaçan bir yenileme de böylece düzelir.

/** Bundan az puanda ortalama gösterilmez, tek kişi belirlemesin. */
export const MIN_RATINGS = 3;
const POPULARITY_DAYS = 30;
const KEEP_DAYS = 90;
const BATCH = 200;
const DAY = 24 * 60 * 60 * 1000;

// Az puanlı eser, sitenin tahmini ortalamasına yakın sayılır.
const PRIOR_SCORE = 3.5;
const PRIOR_COUNT = 5;

const dayBefore = (now: Date, days: number) =>
  new Date(turkeyDate(new Date(now.getTime() - days * DAY)));

async function buildListings(workIds: string[], now: Date) {
  const workId = { in: workIds };
  const [works, chapters, ratings, views] = await Promise.all([
    db.work.findMany({
      where: { id: workId },
      select: {
        id: true,
        title: true,
        synopsis: true,
        publishedAt: true,
        author: { select: { name: true, username: true } },
        tags: { select: { tag: { select: { name: true } } } },
      },
    }),
    db.chapter.groupBy({
      by: ["workId"],
      where: { workId, ...publicChapter },
      _count: { _all: true },
    }),
    db.rating.groupBy({
      by: ["workId"],
      where: {
        workId,
        hiddenAt: null,
        user: { status: UserStatus.ACTIVE, deletedAt: null },
      },
      _count: { _all: true },
      _sum: { score: true },
    }),
    db.workViewDay.groupBy({
      by: ["workId"],
      where: { workId, day: { gt: dayBefore(now, POPULARITY_DAYS) } },
      _sum: { count: true },
    }),
  ]);
  const chapterCounts = new Map(chapters.map((c) => [c.workId, c._count._all]));
  const viewCounts = new Map(views.map((v) => [v.workId, v._sum.count ?? 0]));
  const scores = new Map(
    ratings.map((r) => [
      r.workId,
      { count: r._count._all, sum: r._sum.score ?? 0 },
    ]),
  );

  return works.map(({ id, title, synopsis, publishedAt, author, tags }) => {
    const { count, sum } = scores.get(id) ?? { count: 0, sum: 0 };
    const isRated = count >= MIN_RATINGS;
    return {
      workId: id,
      publishedAt,
      chapterCount: chapterCounts.get(id) ?? 0,
      popularity: viewCounts.get(id) ?? 0,
      ratingAverage: isRated ? sum / count : null,
      ratingScore: isRated
        ? (sum + PRIOR_SCORE * PRIOR_COUNT) / (count + PRIOR_COUNT)
        : 0,
      searchTitle: foldText(
        [title, ...tags.map(({ tag }) => tag.name)].join(" "),
      ),
      searchAuthor: foldText(`${author.name} ${author.username ?? ""}`),
      searchText: foldText(synopsis),
    };
  });
}

type Listing = Awaited<ReturnType<typeof buildListings>>[number];

const isSame = (a: Listing, b: Listing) =>
  (Object.keys(a) as (keyof Listing)[]).every(
    (key) => a[key]?.valueOf() === b[key]?.valueOf(),
  );

async function writeListings(workIds: string[], now: Date): Promise<number> {
  const [next, saved] = await Promise.all([
    buildListings(workIds, now),
    db.workListing.findMany({ where: { workId: { in: workIds } } }),
  ]);
  const savedById = new Map(saved.map((listing) => [listing.workId, listing]));
  const changed = next.filter((listing) => {
    const current = savedById.get(listing.workId);
    return !current || !isSame(listing, current);
  });
  for (const { workId, ...data } of changed) {
    await db.workListing.upsert({
      where: { workId },
      create: { workId, ...data },
      update: data,
    });
  }
  return changed.length;
}

/** Hata, yazarın veya okurun işlemini bozmaz. Saatlik tur düzeltir. */
export async function refreshListings(workIds: string[]): Promise<void> {
  if (workIds.length === 0) return;
  try {
    await writeListings([...new Set(workIds)], new Date());
  } catch (error) {
    log.error("listing.refresh_failed", { error });
  }
}

/** Yazarın adı değişince. */
export async function refreshAuthorListings(authorId: string): Promise<void> {
  const works = await db.work.findMany({
    where: { authorId, deletedAt: null },
    select: { id: true },
  });
  await refreshListings(works.map(({ id }) => id));
}

/** Worker çağırır. Değişen satır sayısını döner. */
export async function refreshAllListings(now: Date): Promise<number> {
  await db.workViewDay.deleteMany({
    where: { day: { lt: dayBefore(now, KEEP_DAYS) } },
  });
  let changed = 0;
  let cursor: string | undefined;
  do {
    const works = await db.work.findMany({
      where: { deletedAt: null, ...(cursor && { id: { gt: cursor } }) },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true },
    });
    changed += await writeListings(
      works.map(({ id }) => id),
      now,
    );
    cursor = works.length === BATCH ? works.at(-1)?.id : undefined;
  } while (cursor);
  return changed;
}
