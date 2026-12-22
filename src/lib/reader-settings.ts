import { z } from "@/lib/zod";

// Okuma ekranının görünümü. Çerezde durur: sunucu sayfayı baştan doğru
// görünümle hazırlar, açılışta renk ve boyut atlaması olmaz.

export const READER_COOKIE = "zindan-okuma";

export const THEMES = ["site", "light", "sepia", "dark"] as const;
export const SIZES = ["16", "18", "20", "22", "25"] as const;
export const FONTS = ["serif", "sans"] as const;
export const LEADINGS = ["1.5", "1.75", "2"] as const;
/** Görsel bölümde veri tasarrufu: yalnızca en küçük sürüm, az ön yükleme. */
export const SAVERS = ["off", "on"] as const;
/** Sayfa sayfa okuyucu: okuma yönü ve geniş ekranda karşılıklı iki sayfa. */
export const DIRECTIONS = ["rtl", "ltr"] as const;
export const SPREADS = ["single", "double"] as const;
/** Görsel bölümün okunuşu: eserin türüne göre ya da okurun seçtiği. */
export const MODES = ["auto", "paged", "scroll"] as const;

// Esere göre seçimde sayfa sayfa okunan türler; geri kalanı dikey şerittir.
const PAGED_TYPES: readonly string[] = ["MANGA"];

/** Görsel bölüm sayfa sayfa mı okunur? Okurun tercihi türün önüne geçer. */
export function isPaged(
  mode: (typeof MODES)[number],
  workType: string,
): boolean {
  if (mode === "auto") return PAGED_TYPES.includes(workType);
  return mode === "paged";
}

const schema = z.object({
  theme: z.enum(THEMES).catch("site"),
  size: z.enum(SIZES).catch("20"),
  font: z.enum(FONTS).catch("serif"),
  leading: z.enum(LEADINGS).catch("1.75"),
  saver: z.enum(SAVERS).catch("off"),
  direction: z.enum(DIRECTIONS).catch("rtl"),
  spread: z.enum(SPREADS).catch("single"),
  mode: z.enum(MODES).catch("auto"),
});

export type ReaderSettings = z.output<typeof schema>;

/** Bozuk veya eski çerezde yalnızca tanınmayan alan varsayılana döner. */
export function parseReaderSettings(value = ""): ReaderSettings {
  const [theme, size, font, leading, saver, direction, spread, mode] =
    value.split("_");
  return schema.parse({
    theme,
    size,
    font,
    leading,
    saver,
    direction,
    spread,
    mode,
  });
}

export function readerCookie(settings: ReaderSettings): string {
  const { theme, size, font, leading, saver, direction, spread, mode } =
    settings;
  const value = [
    theme,
    size,
    font,
    leading,
    saver,
    direction,
    spread,
    mode,
  ].join("_");
  return `${READER_COOKIE}=${value}; path=/oku; max-age=31536000; samesite=lax`;
}
