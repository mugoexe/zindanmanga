import { CHAPTER_PRICE_MAX } from "@/lib/chapter-lock";
import { TIP_MAX, TIP_MESSAGE_MAX } from "@/lib/tips";
import { stripHidden } from "@/lib/validators/text";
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

/** İstek kimliği istemcide üretilir: aynı form iki kez gönderilirse ücret bir kez alınır. */
export const tipSchema = z.object({
  workId: z.uuid(),
  amount: z.number().int().min(1).max(TIP_MAX),
  message: z
    .string()
    .max(TIP_MESSAGE_MAX)
    .transform((value) => stripHidden(value).trim() || null)
    .nullable(),
  requestId: z.uuid(),
});

export const premiumSchema = z.object({
  plan: z.enum(["MONTHLY", "YEARLY"]),
  price: z.number().int().positive(),
  requestId: z.uuid(),
});
