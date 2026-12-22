import type { CouponType } from "@/generated/prisma/enums";

// Kuponun bu sepete uygulanıp uygulanamayacağı. Ödemede (Blok D) aynı kural
// sipariş anında, kilitli satırla yeniden denetlenir.

export type CouponState = {
  type: CouponType;
  value: number;
  minSubtotalKurus: number;
  maxUses: number | null;
  usedCount: number;
  perUserLimit: number;
  startsAt: Date;
  endsAt: Date | null;
  active: boolean;
};

export type CouponProblem =
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "USED_UP"
  | "USER_LIMIT"
  | "MIN_SUBTOTAL";

export function couponProblem(
  coupon: CouponState,
  {
    now,
    subtotalKurus,
    userUses,
  }: {
    now: Date;
    subtotalKurus: number;
    /** Kullanıcının bu kuponla verdiği, iptal edilmemiş siparişler. */
    userUses: number;
  },
): CouponProblem | null {
  if (!coupon.active) return "INACTIVE";
  if (coupon.startsAt > now) return "NOT_STARTED";
  if (coupon.endsAt && coupon.endsAt <= now) return "EXPIRED";
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return "USED_UP";
  }
  if (userUses >= coupon.perUserLimit) return "USER_LIMIT";
  if (subtotalKurus < coupon.minSubtotalKurus) return "MIN_SUBTOTAL";
  return null;
}
