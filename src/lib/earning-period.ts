/** Kazanç dönemi: adres satırındaki kısa ad ve tarih aralığı (bitiş hariç). */
export type EarningPeriodId = "bu-ay" | "gecen-ay" | "tumu";
export type EarningRange = { from?: Date; to?: Date };

export const EARNING_PERIODS: EarningPeriodId[] = ["bu-ay", "gecen-ay", "tumu"];

// Türkiye saati yıl boyu UTC+3; ay sınırı yerel gece yarısıdır.
const OFFSET = 3 * 60 * 60 * 1000;

function monthStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 1) - OFFSET);
}

export function earningRange(
  period: EarningPeriodId,
  now = new Date(),
): EarningRange {
  if (period === "tumu") return {};
  const local = new Date(now.getTime() + OFFSET);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  return period === "bu-ay"
    ? { from: monthStart(year, month), to: monthStart(year, month + 1) }
    : { from: monthStart(year, month - 1), to: monthStart(year, month) };
}
