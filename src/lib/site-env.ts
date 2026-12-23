// next.config.ts ve robots.ts ortak kullanır; bağımlılığı yok.

/** Staging adresi (staging.…) arama motorlarına kapalı tutulur. */
export function isStagingUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).hostname.startsWith("staging.");
  } catch {
    return false;
  }
}
