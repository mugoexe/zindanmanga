import { CHAPTER_PRICE_MAX } from "@/lib/chapter-lock";
import { z } from "zod";

export const tokenPurchaseSchema = z.object({
  packId: z.string().min(1).max(20),
  // İşlemde ayrıca denetlenir: onaysız satın alma başlamaz.
  acceptWaiver: z.boolean(),
});

/** Okurun ekranda gördüğü fiyat da gelir: yazar arada değiştirdiyse ücret alınmaz. */
export const chapterUnlockSchema = z.object({
  chapterId: z.uuid(),
  price: z.number().int().min(1).max(CHAPTER_PRICE_MAX),
});
