import type { ChapterLock } from "@/lib/chapter-lock";

export type PremiumPlanId = "MONTHLY" | "YEARLY";

/** Fiyatlar varsayımdır; iş kararıyla değişir. Süre gün olarak eklenir. */
export const PREMIUM_PLANS: Record<
  PremiumPlanId,
  { price: number; days: number }
> = {
  MONTHLY: { price: 150, days: 30 },
  YEARLY: { price: 1500, days: 365 },
};

/** Bitişe bu kadar gün kala okura hatırlatma gider. */
export const PREMIUM_REMIND_DAYS = 3;

/** Tek seferde biriktirilebilecek en uzun süre (kötüye kullanım ve hata sınırı). */
export const PREMIUM_MAX_DAYS = 3 * 366;

const DAY = 24 * 60 * 60 * 1000;

export function isPremium(
  user: { premiumUntil?: Date | null } | null,
  now = new Date(),
): boolean {
  return Boolean(user?.premiumUntil && user.premiumUntil > now);
}

/** Yeni süre önceki bitişin üstüne eklenir; bitmişse bugünden başlar. */
export function extendPremium(
  current: Date | null,
  days: number,
  now = new Date(),
): { startsAt: Date; endsAt: Date } {
  const startsAt = current && current > now ? current : now;
  return { startsAt, endsAt: new Date(startsAt.getTime() + days * DAY) };
}

/**
 * Premium okur, fiyatı olmayan erken erişim bölümünü açılış tarihini
 * beklemeden okur. Fiyatlı bölüm yine jetonla açılır, yazar geliri azalmaz.
 */
export function premiumOpens(
  lock: ChapterLock,
  user: { premiumUntil?: Date | null } | null,
  now = new Date(),
): boolean {
  return lock.price === null && lock.until !== null && isPremium(user, now);
}
