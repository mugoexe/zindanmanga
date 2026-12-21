import { FINISHED } from "@/lib/reading-position";

// Sayfa sayfa okuyucunun saf kuralları: hangi sayfalar birlikte görünür,
// okunan yer nasıl saklanır, tuş ve kaydırma hangi yöne çevirir.

export type Direction = "rtl" | "ltr";

/**
 * Ekranda birlikte duran sayfaların ilk ve son sırası. Çift sayfada kapak tek
 * başına durur, sonrası ikişer gelir: basılı kitapta karşılıklı sayfalar böyle.
 */
export function spreads(count: number, double: boolean): [number, number][] {
  if (!double) return Array.from({ length: count }, (_, i) => [i, i]);
  const result: [number, number][] = count > 0 ? [[0, 0]] : [];
  for (let start = 1; start < count; start += 2) {
    result.push([start, Math.min(start + 1, count - 1)]);
  }
  return result;
}

/** Sayfanın bulunduğu grubun sırası. */
export function spreadOf(groups: [number, number][], page: number): number {
  const index = groups.findIndex(([, last]) => page <= last);
  return index === -1 ? Math.max(groups.length - 1, 0) : index;
}

/** Okunan sayfayı binde orana çevirir; son sayfa bitmiş sayılır. */
export function pageToPosition(page: number, count: number): number {
  if (count <= 1) return page >= count - 1 ? 1000 : 0;
  return Math.round(
    (Math.min(Math.max(page, 0), count - 1) / (count - 1)) * 1000,
  );
}

/** Kaydırmalı okuyucuda kalınan yer de sayfaya çevrilebilir. */
export function positionToPage(position: number, count: number): number {
  if (count <= 1 || position >= FINISHED) return Math.max(count - 1, 0);
  return Math.min(Math.round((position / 1000) * (count - 1)), count - 1);
}

/**
 * Ok tuşunun anlamı yöne bağlı: sağdan sola okunan mangada sol ok ilerletir.
 * Dönen değer ileri (1), geri (-1) ya da tanınmayan tuş için 0.
 */
export function keyStep(key: string, direction: Direction): -1 | 0 | 1 {
  const forward = direction === "rtl" ? "ArrowLeft" : "ArrowRight";
  const backward = direction === "rtl" ? "ArrowRight" : "ArrowLeft";
  if (key === forward || key === "PageDown") return 1;
  if (key === backward || key === "PageUp") return -1;
  return 0;
}

/** Bundan kısa sürükleme dokunma sayılır, sayfa çevirmez. */
export const SWIPE_MIN = 50;

/** Parmağın yatay kayması: sağdan sola okurken sağa kaydırmak ilerletir. */
export function swipeStep(dx: number, direction: Direction): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN) return 0;
  const toRight = dx > 0;
  return toRight === (direction === "rtl") ? 1 : -1;
}

/**
 * Ekranın kenarına dokunmak çevirir: sağdan sola okurken sol kenar ileri.
 * `x` dokunulan yerin genişliğe oranıdır (0 sol, 1 sağ); ortası boş kalır.
 */
export function tapStep(x: number, direction: Direction): -1 | 0 | 1 {
  if (x > 1 / 3 && x < 2 / 3) return 0;
  const onLeft = x <= 1 / 3;
  return onLeft === (direction === "rtl") ? 1 : -1;
}
