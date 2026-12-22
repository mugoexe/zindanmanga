import type { ProductCategory } from "@/generated/prisma/enums";

// Mağaza kataloğunun saf kuralları: adres parçaları, stok ve fiyat gösterimi.

/** Adreste kategori Türkçe görünür: /magaza?kategori=cikartma. */
export const CATEGORY_SLUGS = {
  FIGURE: "figur",
  STICKER: "cikartma",
  KEYCHAIN: "anahtarlik",
  POSTER: "poster",
  APPAREL: "giyim",
  BOOK: "kitap",
  OTHER: "diger",
} as const satisfies Record<ProductCategory, string>;

export type CategorySlug = (typeof CATEGORY_SLUGS)[ProductCategory];

export const categoryOf = (slug: CategorySlug) =>
  (Object.keys(CATEGORY_SLUGS) as ProductCategory[]).find(
    (category) => CATEGORY_SLUGS[category] === slug,
  )!;

/** Ürün başına en fazla görsel. */
export const PRODUCT_IMAGE_LIMIT = 8;
/** Bu sayı ve altında "son N ürün" yazar. */
export const LOW_STOCK = 5;

export type StockState =
  { kind: "in" } | { kind: "low"; count: number } | { kind: "out" };

export function stockState(stock: number): StockState {
  if (stock <= 0) return { kind: "out" };
  if (stock <= LOW_STOCK) return { kind: "low", count: stock };
  return { kind: "in" };
}

/**
 * Listede gösterilen fiyat: satıştaki varyantların en ucuzu; fiyatlar farklıysa
 * "başlangıç" diye yazılır. Stoğu olan varyant varsa tükenmiş sayılmaz.
 */
export function priceSummary(
  variants: { priceKurus: number; stock: number }[],
) {
  if (variants.length === 0) return null;
  const prices = variants.map(({ priceKurus }) => priceKurus);
  const min = Math.min(...prices);
  return {
    minKurus: min,
    isRange: prices.some((price) => price !== min),
    isSoldOut: variants.every(({ stock }) => stock <= 0),
  };
}

/** Yönetim formunda eser adresi de yapıştırılabilir: ".../eser/kara-kule" → "kara-kule". */
export function workSlugFrom(value: string): string {
  const trimmed = value.trim();
  const match = /\/eser\/([^/?#\s]+)/.exec(trimmed);
  return (match?.[1] ?? trimmed).toLowerCase();
}
