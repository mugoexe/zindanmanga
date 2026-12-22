// Kargo ücreti: basit, tek yerde duran kural. Kargo firmasıyla anlaşma
// yapılınca yalnızca bu değerler değişir. Tutarlar kuruş, ağırlık gram.

export const SHIPPING = {
  /** İlk kilogram dahil sabit ücret. */
  baseKurus: 4990,
  baseGrams: 1000,
  /** Başlayan her ek kilogram için. */
  perExtraKgKurus: 1000,
  /** İndirimden sonraki tutar bunu geçerse kargo ücretsiz. */
  freeOverKurus: 50000,
} as const;

/** `payableKurus`: indirim düşülmüş ara toplam. Boş sepette kargo yok. */
export function shippingKurus(payableKurus: number, grams: number): number {
  if (payableKurus <= 0) return 0;
  if (payableKurus >= SHIPPING.freeOverKurus) return 0;
  const extraKg = Math.max(0, Math.ceil((grams - SHIPPING.baseGrams) / 1000));
  return SHIPPING.baseKurus + extraKg * SHIPPING.perExtraKgKurus;
}

/** Ücretsiz kargoya kalan tutar; zaten ücretsizse 0. */
export const untilFreeShipping = (payableKurus: number) =>
  Math.max(0, SHIPPING.freeOverKurus - payableKurus);
