import { cacheLife, cacheTag } from "next/cache";
import { AgeRating, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { publicWorkFilter } from "@/server/public-works";
import { publicProductFilter } from "@/server/shop";
import { publicChapter } from "@/server/visibility";

export const SITEMAP_TAG = "sitemap";
/** Bir site haritası dosyası en çok 50 bin adres alır; pay bırakıldı. */
export const SITEMAP_CHAPTERS = 40_000;
const SITEMAP_WORKS = 5_000;

/**
 * Arama motoruna verilen adresler. Yalnızca herkese açık içerik: +18 eser,
 * bölümü ve ürünü hiç girmez; gizlenen, silinen, taslak içerik de girmez.
 */
const indexableWork = {
  ...publicWorkFilter,
  ageRating: { not: AgeRating.AGE_18 },
};

export async function getSitemapData() {
  "use cache";
  cacheLife("hours");
  cacheTag(SITEMAP_TAG);
  const [works, chapters, authors, products] = await Promise.all([
    db.work.findMany({
      where: indexableWork,
      orderBy: { publishedAt: "desc" },
      take: SITEMAP_WORKS,
      select: { slug: true, updatedAt: true },
    }),
    db.chapter.findMany({
      where: { ...publicChapter, work: indexableWork },
      orderBy: { publishedAt: "desc" },
      take: SITEMAP_CHAPTERS,
      select: { id: true, updatedAt: true, work: { select: { slug: true } } },
    }),
    db.user.findMany({
      where: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        username: { not: null },
        works: { some: indexableWork },
      },
      orderBy: { id: "desc" },
      take: SITEMAP_WORKS,
      select: { username: true },
    }),
    db.product.findMany({
      where: publicProductFilter,
      orderBy: { publishedAt: "desc" },
      take: SITEMAP_WORKS,
      select: { slug: true, updatedAt: true },
    }),
  ]);
  return {
    works: works.map((w) => ({ path: `/eser/${w.slug}`, at: w.updatedAt })),
    chapters: chapters.map((c) => ({
      path: `/oku/${c.work.slug}/${c.id}`,
      at: c.updatedAt,
    })),
    authors: authors.map((a) => ({ path: `/yazar/${a.username}` })),
    products: products.map((p) => ({
      path: `/magaza/${p.slug}`,
      at: p.updatedAt,
    })),
  };
}
