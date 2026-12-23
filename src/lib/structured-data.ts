import type { WorkType } from "@/generated/prisma/enums";

/**
 * schema.org verisi. Yalnızca düz alanlar; metin kullanıcıdan gelse de
 * JsonLd bileşeni `<` karakterini kaçırır, betik dışına taşamaz.
 */
type Json = Record<string, unknown>;
const CONTEXT = "https://schema.org";

export function workJsonLd(
  base: string,
  work: {
    slug: string;
    title: string;
    synopsis: string;
    type: WorkType;
    coverKey: string | null;
    genre: { name: string };
    author: { name: string; username: string | null };
    chapterCount: number;
  },
): Json {
  const url = new URL(`/eser/${work.slug}`, base).toString();
  return {
    "@context": CONTEXT,
    "@type": work.type === "NOVEL" ? "Book" : "ComicSeries",
    "@id": url,
    url,
    name: work.title,
    inLanguage: "tr",
    genre: work.genre.name,
    ...(work.synopsis && { description: work.synopsis.slice(0, 500) }),
    ...(work.coverKey && {
      image: new URL(`/api/covers/${work.coverKey}`, base).toString(),
    }),
    author: {
      "@type": "Person",
      name: work.author.name,
      ...(work.author.username && {
        url: new URL(`/yazar/${work.author.username}`, base).toString(),
      }),
    },
    ...(work.type === "NOVEL" && { bookFormat: "https://schema.org/EBook" }),
    ...(work.chapterCount > 0 && { numberOfEpisodes: work.chapterCount }),
  };
}

export function chapterJsonLd(
  base: string,
  chapter: { id: string; number: number; title: string | null },
  work: { slug: string; title: string; type: WorkType },
  isFree: boolean,
): Json {
  return {
    "@context": CONTEXT,
    "@type": work.type === "NOVEL" ? "Chapter" : "ComicIssue",
    url: new URL(`/oku/${work.slug}/${chapter.id}`, base).toString(),
    name: chapter.title || `${chapter.number}`,
    position: chapter.number,
    ...(work.type !== "NOVEL" && { issueNumber: chapter.number }),
    inLanguage: "tr",
    isAccessibleForFree: isFree,
    isPartOf: {
      "@type": work.type === "NOVEL" ? "Book" : "ComicSeries",
      "@id": new URL(`/eser/${work.slug}`, base).toString(),
      name: work.title,
    },
  };
}

export function productJsonLd(
  base: string,
  product: {
    slug: string;
    name: string;
    description: string;
    images: { key: string }[];
    variants: { priceKurus: number; stock: number }[];
  },
): Json {
  const prices = product.variants.map((v) => v.priceKurus / 100);
  const inStock = product.variants.some((v) => v.stock > 0);
  return {
    "@context": CONTEXT,
    "@type": "Product",
    url: new URL(`/magaza/${product.slug}`, base).toString(),
    name: product.name,
    description: product.description.slice(0, 500),
    image: product.images.map((image) =>
      new URL(`/api/products/${image.key}`, base).toString(),
    ),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "TRY",
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: product.variants.length,
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };
}

// Satır ve paragraf ayırıcı (U+2028, U+2029): eski ayrıştırıcılarda betiği böler.
const SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, "g");

/** Betik etiketinin içine güvenle konacak metin. */
export function serializeJsonLd(data: Json): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(SEPARATORS, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
}
