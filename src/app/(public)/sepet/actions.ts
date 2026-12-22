"use server";

import { clientIp } from "@/lib/security/client-ip";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getCurrentUser } from "@/lib/session";
import {
  addToCartSchema,
  mergeSchema,
  quoteSchema,
  setQuantitySchema,
} from "@/lib/validators/cart";
import {
  addToCart,
  loadCart,
  mergeGuestCart,
  quoteCart,
  setCartQuantity,
  type CartQuote,
} from "@/server/cart";
import { failure, success, type ActionResult } from "@/server/result";

// Sepet işlemleri. Girişli okurda sepet veritabanında, misafirde tarayıcıda
// durur; misafirin işlemi yalnızca hesaplatır, hiçbir şey yazmaz.

const INVALID = failure(400, "INVALID_INPUT");
const SIGN_IN = failure(401, "SIGN_IN");
/** Sepet sayfası her değişiklikte hesaplatır; insan hızının çok üstü. */
const LIMIT = { window: 60, max: 120 };

async function allowed(userId?: string): Promise<boolean> {
  const key = `cart:${userId ?? (await clientIp())}`;
  return (await consumeRateLimit(key, LIMIT)).allowed;
}

export async function quoteCartAction(
  input: unknown,
): Promise<ActionResult & { quote?: CartQuote }> {
  const values = quoteSchema.safeParse(input);
  if (!values.success) return INVALID;
  const user = await getCurrentUser();
  if (!(await allowed(user?.id))) return failure(429);
  const { lines = [], coupon } = values.data;
  const quote = user
    ? await loadCart(user.id, coupon)
    : await quoteCart(lines, coupon);
  return { ...success, quote };
}

export async function addToCartAction(input: unknown): Promise<
  ActionResult & {
    mode?: "account" | "guest";
    quantity?: number;
    priceKurus?: number;
  }
> {
  const values = addToCartSchema.safeParse(input);
  if (!values.success) return INVALID;
  const user = await getCurrentUser();
  if (!(await allowed(user?.id))) return failure(429);
  const { variantId, quantity, current } = values.data;
  if (user) {
    const result = await addToCart(user.id, variantId, quantity);
    return { ...result, mode: "account" };
  }
  // Misafir: tarayıcı toplam adedi gönderir, stoğa göre kırpılmış hâli döner.
  const quote = await quoteCart([
    { variantId, quantity: Math.min(current + quantity, 99) },
  ]);
  const [line] = quote.lines;
  if (!line) {
    return quote.notices[0]?.kind === "soldOut"
      ? failure(409, "OUT_OF_STOCK")
      : failure(404, "NOT_FOUND");
  }
  return {
    ...success,
    mode: "guest",
    quantity: line.quantity,
    priceKurus: line.unitPriceKurus,
  };
}

export async function setCartQuantityAction(
  input: unknown,
): Promise<ActionResult> {
  const values = setQuantitySchema.safeParse(input);
  if (!values.success) return INVALID;
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  if (!(await allowed(user.id))) return failure(429);
  return setCartQuantity(user.id, values.data.variantId, values.data.quantity);
}

export async function mergeGuestCartAction(
  input: unknown,
): Promise<ActionResult> {
  const values = mergeSchema.safeParse(input);
  if (!values.success) return INVALID;
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  await mergeGuestCart(user.id, values.data);
  return success;
}
