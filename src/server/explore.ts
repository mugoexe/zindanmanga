import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { searchWords, typoPatterns } from "@/lib/search";
import type { CurrentUser } from "@/lib/session";
import type { ExploreQuery, Sort } from "@/lib/validators/explore";
import { visibleWork } from "@/server/reading";

const PAGE_SIZE = 24;
/** Bundan çok sonuç tek tek sayılmaz, "1000+" yazılır. */
export const COUNT_MAX = 1000;

type Where = Prisma.WorkListingWhereInput;

const ORDER: Record<Sort, Prisma.WorkListingOrderByWithRelationInput[]> = {
  populer: [
    { popularity: "desc" },
    { publishedAt: "desc" },
    { workId: "desc" },
  ],
  yeni: [{ publishedAt: "desc" }, { workId: "desc" }],
  puan: [{ ratingScore: "desc" }, { popularity: "desc" }, { workId: "desc" }],
};

const inName = (text: string): Where[] => [
  { searchTitle: { contains: text } },
  { searchAuthor: { contains: text } },
];

/** Bütün kelimeler adda, etikette veya yazarda. */
const matchesName = (words: string[]): Where => ({
  AND: words.map((word) => ({ OR: inName(word) })),
});

/** Bütün kelimeler özet dahil herhangi bir yerde. */
const matchesAny = (words: string[]): Where => ({
  AND: words.map((word) => ({
    OR: [...inName(word), { searchText: { contains: word } }],
  })),
});

/** Her kelimede bir harf hatası hoş görülür. */
const matchesClosely = (words: string[]): Where => ({
  AND: words.map((word) => ({ OR: typoPatterns(word).flatMap(inName) })),
});

/** Kartta gösterilenler. */
export const listedFields = {
  workId: true,
  chapterCount: true,
  ratingAverage: true,
  work: {
    select: {
      slug: true,
      title: true,
      coverKey: true,
      stage: true,
      type: true,
      genre: { select: { name: true } },
    },
  },
} satisfies Prisma.WorkListingSelect;

type ListedRow = Prisma.WorkListingGetPayload<{
  select: typeof listedFields;
}>;

export function toListedWork({ workId, work, ...rest }: ListedRow) {
  return { id: workId, ...rest, ...work, genre: work.genre.name };
}

export type ListedWorkView = ReturnType<typeof toListedWork>;

function findPage(where: Where, sort: Sort, take: number, cursor?: string) {
  return db.workListing.findMany({
    where,
    orderBy: ORDER[sort],
    take,
    ...(cursor && { cursor: { workId: cursor }, skip: 1 }),
    select: listedFields,
  });
}

/**
 * Yayındaki eserler, filtrelenmiş ve sıralanmış. Aramada adı, etiketi veya
 * yazarı uyanlar önce, yalnızca özeti uyanlar sonra gelir. Hiçbir şey
 * bulunamazsa yazım hatasına izin veren ikinci bir arama yapılır.
 */
export async function exploreWorks(
  user: Pick<CurrentUser, "adultConfirmedAt"> | null,
  { q, bicim, tur, etiket, durum, yas, bolum, sirala, imlec }: ExploreQuery,
) {
  const base: Where = {
    work: {
      // Yaş koşulu ayrı durur: seçilen yaş sınıfı onu ezip geçemesin.
      AND: [
        visibleWork(user ?? { adultConfirmedAt: null }),
        {
          type: bicim,
          genreSlug: tur,
          stage: durum,
          ageRating: yas,
          ...(etiket && { tags: { some: { tag: { slug: etiket } } } }),
        },
      ],
    },
    ...(bolum && { chapterCount: { gte: bolum } }),
  };
  const words = searchWords(q ?? "");
  // Yalnızca noktalama yazılmışsa hiçbir esere uymaz.
  if (q && words.length === 0) {
    return { items: [], count: 0, isClose: false, next: undefined };
  }

  const count = (where: Where) =>
    db.workListing.count({ where, take: COUNT_MAX + 1 });
  let where: Where = words.length ? { AND: [base, matchesAny(words)] } : base;
  let total = await count(where);
  let isClose = false;
  if (total === 0 && words.length > 0) {
    where = { AND: [base, matchesClosely(words)] };
    total = await count(where);
    isClose = total > 0;
  }

  let rows;
  if (words.length === 0 || isClose) {
    rows = await findPage(where, sirala, PAGE_SIZE + 1, imlec);
  } else {
    const byName = { AND: [base, matchesName(words)] };
    const byText = { AND: [where], NOT: matchesName(words) };
    // İmleç özet bölümündeyse ad bölümü bitmiştir.
    const isPastNames =
      imlec !== undefined &&
      (await db.workListing.count({
        where: { AND: [byName, { workId: imlec }] },
      })) === 0;
    rows = isPastNames
      ? await findPage(byText, sirala, PAGE_SIZE + 1, imlec)
      : await findPage(byName, sirala, PAGE_SIZE + 1, imlec);
    if (!isPastNames && rows.length <= PAGE_SIZE) {
      rows.push(
        ...(await findPage(byText, sirala, PAGE_SIZE + 1 - rows.length)),
      );
    }
  }
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items: items.map(toListedWork),
    count: total,
    isClose,
    next: rows.length > PAGE_SIZE ? items.at(-1)?.workId : undefined,
  };
}

export function findTag(slug: string) {
  return db.tag.findUnique({ where: { slug }, select: { name: true } });
}
