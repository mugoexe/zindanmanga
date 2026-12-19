import {
  ChapterStatus,
  UserStatus,
  WorkStatus,
} from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { FINISHED } from "@/lib/reading-position";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import { flushProgress } from "@/server/progress-buffer";
import { visibleAge, visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";

// Okurun kendi kütüphanesi. Her sorgu oturumdaki kullanıcıyla sınırlıdır,
// listeyi sahibinden başkası görmez.

const PAGE_SIZE = 20;

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;

const workFields = {
  id: true,
  slug: true,
  title: true,
  coverKey: true,
  status: true,
  deletedAt: true,
  hiddenAt: true,
  author: {
    select: { name: true, username: true, status: true, deletedAt: true },
  },
} as const;

const placeFields = {
  workId: true,
  position: true,
  chapter: {
    select: {
      id: true,
      number: true,
      status: true,
      deletedAt: true,
      hiddenAt: true,
    },
  },
} as const;

interface WorkRow {
  id: string;
  slug: string;
  title: string;
  coverKey: string | null;
  status: WorkStatus;
  deletedAt: Date | null;
  hiddenAt: Date | null;
  author: {
    name: string;
    username: string | null;
    status: UserStatus;
    deletedAt: Date | null;
  };
}

interface PlaceRow {
  workId: string;
  position: number;
  chapter: {
    id: string;
    number: number;
    status: ChapterStatus;
    deletedAt: Date | null;
    hiddenAt: Date | null;
  };
}

const isPublic = ({ status, deletedAt, hiddenAt, author }: WorkRow) =>
  status === WorkStatus.PUBLISHED &&
  !deletedAt &&
  !hiddenAt &&
  author.status === UserStatus.ACTIVE &&
  !author.deletedAt &&
  author.username !== null;

/** Sayfadaki bütün eserlerin sırada bekleyen bölümleri, iki sorguda. */
async function findUpcoming(places: PlaceRow[]) {
  if (places.length === 0) return new Map<string, never>();
  const groups = await db.chapter.groupBy({
    by: ["workId"],
    where: {
      ...publicChapter,
      OR: places.map(({ workId, chapter }) => ({
        workId,
        number: { gt: chapter.number },
      })),
    },
    _count: { _all: true },
    _min: { number: true },
  });
  const nextChapters = await db.chapter.findMany({
    where: {
      ...publicChapter,
      OR: groups.map(({ workId, _min }) => ({
        workId,
        number: _min.number ?? 0,
      })),
    },
    select: { id: true, number: true, workId: true },
  });
  const nextByWork = new Map(nextChapters.map((item) => [item.workId, item]));
  return new Map(
    groups.map(({ workId, _count }) => [
      workId,
      { count: _count._all, next: nextByWork.get(workId) },
    ]),
  );
}

async function describe(works: WorkRow[], places: PlaceRow[]) {
  const placeByWork = new Map(places.map((place) => [place.workId, place]));
  const upcoming = await findUpcoming(places);

  return works.map((work) => {
    const { id, slug, title, author } = work;
    // Yayından kalkan eserden yalnızca adı görünür, sayfasına gidilmez.
    if (!isPublic(work)) return { id, title, isAvailable: false as const };

    const place = placeByWork.get(id);
    const { count = 0, next } = upcoming.get(id) ?? {};
    const isReadable =
      place?.chapter.status === ChapterStatus.PUBLISHED &&
      !place.chapter.deletedAt &&
      !place.chapter.hiddenAt;
    const isFinished = !isReadable || place.position >= FINISHED;
    const current = isFinished ? next : undefined;
    return {
      id,
      slug,
      title,
      coverKey: work.coverKey,
      author: author.name,
      isAvailable: true as const,
      progress: place && {
        number: place.chapter.number,
        percent: Math.round(place.position / 10),
        /** Kaldığı bölümden sonra yayında olan bölüm sayısı. */
        upcoming: count,
        /** "Devam et" bağlantısı. Okunacak bölüm kalmadıysa yoktur. */
        chapterId: current?.id ?? (isReadable ? place.chapter.id : undefined),
      },
    };
  });
}

export type LibraryEntry = Awaited<ReturnType<typeof describe>>[number];

function page<T extends { workId: string }>(rows: T[]) {
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? items.at(-1)?.workId : undefined,
  };
}

const after = (userId: string, cursor?: string) => ({
  take: PAGE_SIZE + 1,
  ...(cursor && {
    cursor: { userId_workId: { userId, workId: cursor } },
    skip: 1,
  }),
});

/** Okumaya başladığı eserler, en son okunan üstte. */
export async function listContinue(user: Reader, cursor?: string) {
  await flushProgress(user.id);
  const rows = await db.readingProgress.findMany({
    where: { userId: user.id, work: visibleWork(user) },
    orderBy: [{ updatedAt: "desc" }, { workId: "desc" }],
    ...after(user.id, cursor),
    select: { ...placeFields, work: { select: workFields } },
  });
  const { items, nextCursor } = page(rows);
  return {
    items: await describe(
      items.map(({ work }) => work),
      items,
    ),
    nextCursor,
  };
}

/** Kütüphaneye eklediği eserler, en son eklenen üstte. */
export async function listLibrary(user: Reader, cursor?: string) {
  await flushProgress(user.id);
  const rows = await db.libraryItem.findMany({
    where: { userId: user.id, work: visibleAge(user) },
    orderBy: [{ createdAt: "desc" }, { workId: "desc" }],
    ...after(user.id, cursor),
    select: { workId: true, work: { select: workFields } },
  });
  const { items, nextCursor } = page(rows);
  const places = await db.readingProgress.findMany({
    where: {
      userId: user.id,
      workId: { in: items.map(({ workId }) => workId) },
    },
    select: placeFields,
  });
  return {
    items: await describe(
      items.map(({ work }) => work),
      places,
    ),
    nextCursor,
  };
}

export async function isInLibrary(
  userId: string,
  workId: string,
): Promise<boolean> {
  return (await db.libraryItem.count({ where: { userId, workId } })) > 0;
}

export async function addToLibrary(
  user: Reader,
  workId: string,
): Promise<ActionResult> {
  const limit = { window: 60, max: 60 };
  if (!(await consumeRateLimit(`library:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const work = await db.work.count({
    where: { id: workId, ...visibleWork(user) },
  });
  if (!work) return failure(404, "NOT_FOUND");
  await db.libraryItem.createMany({
    data: [{ userId: user.id, workId }],
    skipDuplicates: true,
  });
  return success;
}

/** Eser yayından kalkmış olsa da çıkarılabilir. */
export async function removeFromLibrary(
  userId: string,
  workId: string,
): Promise<ActionResult> {
  await db.libraryItem.deleteMany({ where: { userId, workId } });
  return success;
}
