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
