// Bahşiş sınırları ve platform payı hesabı. Değerler veritabanındaki CHECK
// kısıtlarıyla aynıdır (20261224120000_bahsis_kazanc).
export const TIP_MAX = 1000;
export const TIP_MESSAGE_MAX = 280;
export const TIP_PRESETS = [10, 50, 100] as const;
export const FEE_PERCENT_MAX = 50;
/** Varsayım: yönetici ayarlardan değiştirir. */
export const DEFAULT_FEE_PERCENT = 20;

/**
 * Platform payı aşağı yuvarlanır: küçük kesir yazarın lehinedir. Kesinti ile
 * net her zaman brütü tam olarak böler.
 */
export function splitEarning(
  gross: number,
  feePercent: number,
): { fee: number; net: number } {
  const fee = Math.floor((gross * feePercent) / 100);
  return { fee, net: gross - fee };
}

/** Ödeme talebinin en küçük tutarı (jeton). Varsayım; iş kararıyla değişir. */
export const PAYOUT_MIN = 100;
