import { z } from "@/lib/zod";

/** Sepette en fazla bu kadar farklı ürün seçeneği. */
export const CART_MAX_LINES = 30;
/** Bir seçenekten en fazla (veritabanı kısıtıyla aynı). */
export const LINE_MAX_QUANTITY = 99;

const quantity = z.coerce.number().int().min(1).max(LINE_MAX_QUANTITY);

export const cartLineSchema = z.object({
  variantId: z.uuid(),
  quantity,
  /** Misafir sepetinde, okurun son gördüğü fiyat. */
  seenPriceKurus: z.number().int().positive().optional(),
});

export type CartLine = z.output<typeof cartLineSchema>;

export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,40}$/);

export const quoteSchema = z.object({
  lines: z.array(cartLineSchema).max(CART_MAX_LINES).optional(),
  coupon: couponCodeSchema.optional(),
});

export const addToCartSchema = z.object({
  variantId: z.uuid(),
  /** Eklenecek adet. */
  quantity,
  /** Misafir sepetinde bu seçenekten zaten olan adet. */
  current: z.coerce.number().int().min(0).max(LINE_MAX_QUANTITY).default(0),
});

export const setQuantitySchema = z.object({
  variantId: z.uuid(),
  // 0: sepetten çıkar.
  quantity: z.coerce.number().int().min(0).max(LINE_MAX_QUANTITY),
});

export const mergeSchema = z.array(cartLineSchema).max(CART_MAX_LINES);

export const checkoutSchema = z.object({
  addressId: z.uuid(),
  coupon: couponCodeSchema.optional(),
  expectedTotalKurus: z.number().int().positive(),
  // Ön bilgilendirme ve mesafeli satış sözleşmesinin onayı (işlemde denetlenir).
  acceptTerms: z.boolean(),
});
