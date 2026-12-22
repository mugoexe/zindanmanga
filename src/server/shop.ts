import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import {
  AgeRating,
  ProductStatus,
  type ProductCategory,
} from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { publicWorkFilter } from "@/server/public-works";
import { SHOP_TAG } from "@/server/work-cache";

// Okurun gördüğü katalog. Sonuçlar önbellektedir; yönetimde bir ürün
// değişince ya da eser gizlenince SHOP_TAG tazelenir.

export const CATALOG_PAGE_SIZE = 24;
const LIFE = { stale: 60, revalidate: 300, expire: 3600 };

/**
 * Esere bağlı ürün, eser okura açık olduğu sürece görünür. 18 yaş ve üstü
 * esere bağlı ürün mağazada hiç yer almaz (yönetim bağlamaya da izin vermez).
 */
export const publicProductFilter = {
  status: ProductStatus.PUBLISHED,
  deletedAt: null,
  variants: { some: { archivedAt: null } },
  OR: [
    { workId: null },
    {
      work: {
        ...publicWorkFilter,
        ageRating: { not: AgeRating.AGE_18 },
      },
    },
  ],
} satisfies Prisma.ProductWhereInput;

const activeVariants = {
  where: { archivedAt: null },
  orderBy: { position: "asc" },
} satisfies Prisma.Product$variantsArgs;

const cardFields = {
  id: true,
  slug: true,
  name: true,
  category: true,
  workId: true,
  images: {
    orderBy: { position: "asc" },
    take: 1,
    select: { key: true },
  },
  variants: {
    ...activeVariants,
    select: { priceKurus: true, stock: true },
  },
} satisfies Prisma.ProductSelect;

export type ProductCard = Prisma.ProductGetPayload<{
  select: typeof cardFields;
}>;

/** Yeni ürün önce. İmleç son ürünün kimliği. */
export async function listCatalog(
  category: ProductCategory | undefined,
  cursor: string | undefined,
) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(SHOP_TAG);

  const rows = await db.product.findMany({
    where: { ...publicProductFilter, ...(category && { category }) },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: CATALOG_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: cardFields,
  });
  const items = rows.slice(0, CATALOG_PAGE_SIZE);
  return {
    items,
    next: rows.length > CATALOG_PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

export async function getPublicProduct(slug: string) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(SHOP_TAG);

  return db.product.findFirst({
    where: { slug, ...publicProductFilter },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      category: true,
      images: {
        orderBy: { position: "asc" },
        select: { id: true, key: true, alt: true },
      },
      variants: {
        ...activeVariants,
        select: { id: true, name: true, priceKurus: true, stock: true },
      },
      work: {
        select: { slug: true, title: true, author: { select: { name: true } } },
      },
    },
  });
}

/** Eser sayfasındaki "bu eserin ürünleri". */
export async function listWorkProducts(workId: string) {
  "use cache";
  cacheLife(LIFE);
  cacheTag(SHOP_TAG);

  return db.product.findMany({
    where: { ...publicProductFilter, workId },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 4,
    select: cardFields,
  });
}
