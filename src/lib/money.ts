import type { CouponType } from "@/generated/prisma/enums";

// Tutarlar kuruş cinsinden tam sayıdır; TL'ye yalnızca gösterirken çevrilir.
// Sepet ve sipariş tutarı her zaman sunucuda buradaki kurallarla hesaplanır,
// istemcinin gönderdiği tutara güvenilmez (Blok D).

const formatter = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
});

/** 12990 → "₺129,90". */
export const formatKurus = (kurus: number) => formatter.format(kurus / 100);

export type CouponRule = {
  type: CouponType;
  value: number;
  minSubtotalKurus: number;
};

/**
 * Kuponun ara toplama uyguladığı indirim. Yüzde aşağı yuvarlanır (okur
 * aleyhine kuruş yuvarlanmaz, satıcı aleyhine de fazla verilmez); indirim
 * ara toplamı aşamaz. Alt sınırın altında kupon uygulanmaz.
 */
export function couponDiscount(subtotalKurus: number, coupon: CouponRule) {
  if (subtotalKurus < coupon.minSubtotalKurus) return 0;
  const raw =
    coupon.type === "PERCENT"
      ? Math.floor((subtotalKurus * coupon.value) / 100)
      : coupon.value;
  return Math.min(Math.max(raw, 0), subtotalKurus);
}

export type OrderAmounts = {
  subtotalKurus: number;
  shippingKurus: number;
  discountKurus: number;
  totalKurus: number;
};

/** Kalemlerden sipariş tutarları; veritabanındaki Order_total kuralıyla aynı. */
export function orderAmounts(
  items: { unitPriceKurus: number; quantity: number }[],
  shippingKurus: number,
  coupon?: CouponRule,
): OrderAmounts {
  const subtotalKurus = items.reduce(
    (sum, { unitPriceKurus, quantity }) => sum + unitPriceKurus * quantity,
    0,
  );
  const discountKurus = coupon ? couponDiscount(subtotalKurus, coupon) : 0;
  return {
    subtotalKurus,
    shippingKurus,
    discountKurus,
    totalKurus: subtotalKurus + shippingKurus - discountKurus,
  };
}
