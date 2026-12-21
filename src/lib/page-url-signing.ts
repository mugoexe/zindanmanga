import { createHmac, timingSafeEqual } from "node:crypto";

// İmzalı adres 30 dakikalık dilimlere sabitlenir: aynı dilimde herkes aynı
// adresi alır, CDN tek kopya saklar. Geçerlilik 30 ile 60 dakika arasıdır.
export const PAGE_URL_WINDOW = 30 * 60 * 1000;

/** Bu an için verilecek adresin son geçerlilik anı (saniye). */
export function pageUrlExpiry(now: number): number {
  return (Math.floor(now / PAGE_URL_WINDOW) + 2) * (PAGE_URL_WINDOW / 1000);
}

const signature = (key: Buffer, path: string, expires: number) =>
  createHmac("sha256", key)
    .update(`${path}:${expires}`)
    .digest("base64url")
    .slice(0, 22);

/** `path`: sayfalar/ önekinden sonraki kısım (<sayfa>/<dosya>). */
export function signPagePath(
  key: Buffer,
  path: string,
  expires: number,
): string {
  return `/api/pages/${path}?e=${expires}&s=${signature(key, path, expires)}`;
}

export type PageUrlCheck = "ok" | "expired" | "invalid";

export function verifyPagePath(
  key: Buffer,
  path: string,
  expires: string | null,
  given: string | null,
  now: number,
): PageUrlCheck {
  const seconds = Number(expires);
  if (!given || !Number.isSafeInteger(seconds)) return "invalid";
  const expected = Buffer.from(signature(key, path, seconds));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return "invalid";
  }
  // Gelecekte çok ileri tarih imzalanmış olamaz; yine de sınırla.
  const remaining = seconds * 1000 - now;
  if (remaining <= 0) return "expired";
  return remaining > 2 * PAGE_URL_WINDOW ? "invalid" : "ok";
}
