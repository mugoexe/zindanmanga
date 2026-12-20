import { z } from "zod";

// Sayfa satırının `segments` alanı. Okuyucu buradan srcset kurar.
export const pageSegmentsSchema = z.array(
  z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    blurhash: z.string().min(6).max(100),
    variants: z
      .array(
        z.object({
          width: z.number().int().positive(),
          height: z.number().int().positive(),
          webp: z.string().min(1),
          avif: z.string().min(1),
        }),
      )
      .min(1),
  }),
);

export type PageSegments = z.infer<typeof pageSegmentsSchema>;

// İşlenmiş sayfa dosyası: sayfalar/<sayfa>/<parça>-<genişlik>-<özet>.<uzantı>
const PAGE_FILE = /^[0-9]{1,3}-[0-9]{2,4}-[0-9a-f]{16}\.(webp|avif)$/;
const PAGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Okur adresinden depo anahtarı; işlenmiş sayfa dosyası değilse null. */
export function pageFileKey(pageId: string, file: string): string | null {
  return PAGE_ID.test(pageId) && PAGE_FILE.test(file)
    ? `sayfalar/${pageId}/${file}`
    : null;
}

/** Okurun gördüğü adres: uygulama üzerinden, CDN önbelleğine uygun. */
export function publicPageUrl(key: string): string {
  return `/api/pages/${key.replace(/^sayfalar\//, "")}`;
}

/** Anahtarları adrese çevirir (eşzamanlı sürüm). */
export function mapSegments(
  segments: PageSegments,
  toUrl: (key: string) => string,
): PageSegments {
  return segments.map((segment) => ({
    ...segment,
    variants: segment.variants.map((variant) => ({
      ...variant,
      webp: toUrl(variant.webp),
      avif: toUrl(variant.avif),
    })),
  }));
}

/** Veritabanındaki hazır sayfalar okurun göreceği biçime: bozuk kayıt atlanır. */
export function readyPages(
  pages: { id: string; segments: unknown }[],
): { id: string; segments: PageSegments }[] {
  return pages.flatMap(({ id, segments }) => {
    const parsed = pageSegmentsSchema.safeParse(segments).data;
    return parsed ? [{ id, segments: mapSegments(parsed, publicPageUrl) }] : [];
  });
}

/** Depo anahtarlarını görüntülenebilir adreslere çevirir. */
export async function resolveSegments(
  segments: PageSegments,
  toUrl: (key: string) => Promise<string>,
): Promise<PageSegments> {
  return Promise.all(
    segments.map(async (segment) => ({
      ...segment,
      variants: await Promise.all(
        segment.variants.map(async (variant) => ({
          ...variant,
          webp: await toUrl(variant.webp),
          avif: await toUrl(variant.avif),
        })),
      ),
    })),
  );
}
