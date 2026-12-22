// Bölüm kilidi. Zamanlı kilitte bölüm yayında ve listede görünür, açılış anına
// dek okunamaz (erken erişim). Fiyat verilmişse okur jetonla erken açabilir;
// fiyat olup tarih yoksa bölüm kalıcı olarak ücretlidir.
export const LOCK_MAX_DAYS = 90;
export const CHAPTER_PRICE_MAX = 500;

export type ChapterLock = {
  /** Ücretsiz açılış anı; null ise bölüm kalıcı olarak ücretli. */
  until: Date | null;
  /** Jetonla açma fiyatı; null ise yalnızca beklenir. */
  price: number | null;
};

/** Kilit sürüyorsa açılış anı, sürmüyorsa null. */
export function lockedUntil(
  unlockAt: Date | null | undefined,
  now = Date.now(),
): Date | null {
  return unlockAt && unlockAt.getTime() > now ? unlockAt : null;
}

/** Bölüm şu an kilitliyse kilidin biçimi, değilse null. */
export function chapterLock(
  chapter: { unlockAt: Date | null; unlockPrice: number | null },
  now = Date.now(),
): ChapterLock | null {
  const until = lockedUntil(chapter.unlockAt, now);
  if (until) return { until, price: chapter.unlockPrice };
  // Tarih geçti: erken erişim bitti, bölüm herkese açık.
  if (chapter.unlockAt) return null;
  return chapter.unlockPrice
    ? { until: null, price: chapter.unlockPrice }
    : null;
}
