import { readyPages } from "@/lib/page-segments";
import { cacheLife, cacheTag } from "next/cache";
import {
  AgeRating,
  PageStatus,
  UserStatus,
  WorkStatus,
} from "@/generated/prisma/enums";
import { cleanDocument, emptyDocument } from "@/lib/chapter-document";
import { db } from "@/lib/db";
import { countChapters } from "@/server/chapter-counts";
import { authorTag, authorWorksTag, workTag } from "@/server/work-cache";
import { publicChapter } from "@/server/visibility";

// Okurların gördüğü veriler. Taslak, silinmiş ve hesabı kapalı yazarın eseri
// buradan hiç çıkmaz. Sonuçlar önbellektedir, değişince work-cache.ts tazeler.

const PAGE_SIZE = 50;
const AUTHOR_PAGE_SIZE = 24;
// Tazeleme isteği ulaşmazsa bile eski veri birkaç dakikadan uzun yaşamasın.
const LIFE = { stale: 60, revalidate: 300, expire: 3600 };

export const publicWorkFilter = {
  status: WorkStatus.PUBLISHED,
  deletedAt: null,
  // Moderasyonca kaldırılmış.
  hiddenAt: null,
  author: {
    status: UserStatus.ACTIVE,
    deletedAt: null,
    username: { not: null },
  },
};

const publicWork = (slug: string) => ({ slug, ...publicWorkFilter });

const chapterFields = {
  id: true,
  number: true,
  title: true,
  wordCount: true,
  publishedAt: true,
  // Kilit önbellekten bağımsız, istek anında denetlenir (chapterLock).
  unlockAt: true,
  unlockPrice: true,
};

/**
 * `canSeeAdult` yalnızca yaşı onaylı hesapta true verilir (bkz. openWork).
 * Verilmezse 18 yaş ve üstü eserin hiçbir bilgisi dönmez.
 */
export async function getPublicWork(slug: string, canSeeAdult = false) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(workTag(slug));

  const work = await db.work.findFirst({
    where: publicWork(slug),
    select: {
      id: true,
      title: true,
      slug: true,
      synopsis: true,
      coverKey: true,
      type: true,
      ageRating: true,
      stage: true,
      warnings: true,
      genre: { select: { slug: true, name: true } },
      tags: {
        orderBy: { position: "asc" },
        select: { tag: { select: { slug: true, name: true } } },
      },
      author: {
        select: {
          id: true,
          name: true,
          username: true,
          image: true,
          profile: { select: { bio: true } },
        },
      },
    },
  });
  if (!work) return null;
  cacheTag(authorTag(work.author.id));
  if (work.ageRating === AgeRating.AGE_18 && !canSeeAdult) {
    return { isAdult: true as const };
  }

  const edge = (order: "asc" | "desc") =>
    db.chapter.findFirst({
      where: { ...publicChapter, work: { slug } },
      orderBy: { number: order },
      select: { id: true, number: true },
    });
  const [first, latest, chapterCount] = await Promise.all([
    edge("asc"),
    edge("desc"),
    db.chapter.count({ where: { ...publicChapter, workId: work.id } }),
  ]);
  const { tags, genre, ...rest } = work;
  return {
    ...rest,
    isAdult: false as const,
    genre,
    tags: tags.map(({ tag }) => tag),
    chapterCount,
    first,
    latest,
  };
}

/** `after`: önceki sayfanın son bölüm numarası. */
export async function listPublicChapters(
  slug: string,
  newestFirst: boolean,
  after?: number,
) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(workTag(slug));

  const chapters = await db.chapter.findMany({
    where: {
      ...publicChapter,
      work: publicWork(slug),
      ...(after && { number: newestFirst ? { lt: after } : { gt: after } }),
    },
    orderBy: { number: newestFirst ? "desc" : "asc" },
    take: PAGE_SIZE + 1,
    select: chapterFields,
  });
  const items = chapters.slice(0, PAGE_SIZE);
  return {
    items,
    next: chapters.length > PAGE_SIZE ? items.at(-1)?.number : undefined,
  };
}

/** Okuma sayfası: metin, yazar notu ve komşu bölümler. */
export async function getPublicChapter(
  slug: string,
  chapterId: string,
  canSeeAdult = false,
) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(workTag(slug));

  const work = {
    ...publicWork(slug),
    ...(!canSeeAdult && { ageRating: { not: AgeRating.AGE_18 } }),
  };
  const chapter = await db.chapter.findFirst({
    where: { id: chapterId, ...publicChapter, work },
    select: {
      ...chapterFields,
      authorNote: true,
      text: { select: { content: true } },
      // Görsel bölümde yalnızca işlenmiş sayfalar okura gider.
      pages: {
        where: { status: PageStatus.READY },
        orderBy: { position: "asc" },
        select: { id: true, segments: true },
      },
    },
  });
  if (!chapter) return null;

  const neighbour = (
    number: { lt: number } | { gt: number },
    order: "asc" | "desc",
  ) =>
    db.chapter.findFirst({
      where: { ...publicChapter, work, number },
      orderBy: { number: order },
      select: { id: true, number: true, title: true },
    });
  const [previous, next] = await Promise.all([
    neighbour({ lt: chapter.number }, "desc"),
    neighbour({ gt: chapter.number }, "asc"),
  ]);
  const { text, pages, ...rest } = chapter;
  return {
    ...rest,
    pages: readyPages(pages),
    content: cleanDocument(text?.content) ?? emptyDocument(),
    previous,
    next,
  };
}

/** Yazar sayfası: yayındaki eserleri, en yeni yayımlanan üstte. */
export async function listAuthorWorks(
  authorId: string,
  canSeeAdult: boolean,
  cursor?: string,
) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(authorWorksTag(authorId));

  const works = await db.work.findMany({
    where: {
      ...publicWorkFilter,
      authorId,
      ...(!canSeeAdult && { ageRating: { not: AgeRating.AGE_18 } }),
    },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: AUTHOR_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      slug: true,
      title: true,
      coverKey: true,
      genre: { select: { name: true } },
    },
  });
  const page = works.slice(0, AUTHOR_PAGE_SIZE);
  const counts = await countChapters(
    page.map(({ id }) => id),
    publicChapter,
  );
  const items = page.map((work) => ({
    ...work,
    _count: { chapters: counts.get(work.id) ?? 0 },
  }));
  return {
    items,
    nextCursor: works.length > AUTHOR_PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}
