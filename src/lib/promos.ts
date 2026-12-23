/**
 * Tanıtım gösterilebilir mi? Premium okur reklamsız okur; +18 eserde hiç
 * tanıtım gösterilmez (reklam kuralı). Karar sunucuda verilir.
 */
export function promosAllowed(
  viewer: { premiumUntil?: Date | null } | null,
  ageRating: string,
  now = new Date(),
): boolean {
  if (ageRating === "AGE_18") return false;
  return !(viewer?.premiumUntil && viewer.premiumUntil > now);
}

/** Aynı sayfa hep aynı kartı gösterir; sayfalar arasında kartlar dönüşür. */
export function pickPromo<T>(items: T[], seed: string): T | null {
  if (items.length === 0) return null;
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return items[hash % items.length]!;
}
