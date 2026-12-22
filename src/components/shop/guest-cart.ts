import { z } from "zod";
import { cartLineSchema, type CartLine } from "@/lib/validators/cart";

// Misafir sepeti tarayıcıda durur. Bozuk ya da elle değiştirilmiş kayıt
// sessizce boşalır; fiyat ve stok her açılışta sunucuda yeniden hesaplanır.

const KEY = "zindan-sepet";
const COUPON_KEY = "zindan-kupon";

export function readGuestCart(): CartLine[] {
  try {
    const parsed = z
      .array(cartLineSchema)
      .safeParse(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function writeGuestCart(lines: CartLine[]): void {
  try {
    if (lines.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // Gizli pencere ya da dolu depo: sepet bu oturumda kalmaz.
  }
}

/** Ödemeye kadar aynı sekmede kalan kupon kodu. */
export function readCoupon(): string | undefined {
  try {
    return sessionStorage.getItem(COUPON_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeCoupon(code: string | undefined): void {
  try {
    if (code) sessionStorage.setItem(COUPON_KEY, code);
    else sessionStorage.removeItem(COUPON_KEY);
  } catch {
    // Depo yoksa kupon yalnızca bu sayfada kalır.
  }
}
