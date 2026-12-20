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
