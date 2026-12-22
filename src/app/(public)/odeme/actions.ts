"use server";

import { clientIp } from "@/lib/security/client-ip";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { checkoutSchema } from "@/lib/validators/cart";
import { requireUser } from "@/server/guards";
import { placeOrder } from "@/server/orders";
import { paymentsEnabled, startPayment } from "@/server/payments";
import { failure, success, type ActionResult } from "@/server/result";

/** Siparişi verir ve iyzico ödeme sayfasının adresini döner. */
export async function startCheckoutAction(
  input: unknown,
): Promise<ActionResult & { url?: string }> {
  const user = await requireUser("/odeme");
  const values = checkoutSchema.safeParse(input);
  if (!values.success) return failure(400, "INVALID_INPUT");
  if (!paymentsEnabled()) return failure(503, "PAYMENT_UNAVAILABLE");
  const limit = await consumeRateLimit(`checkout:${user.id}`, {
    window: 600,
    max: 10,
  });
  if (!limit.allowed) return failure(429);

  if (!values.data.acceptTerms) return failure(400, "TERMS_REQUIRED");
  const placed = await placeOrder(user.id, values.data);
  if (!placed.order) return placed;
  const payment = await startPayment(placed.order, {
    userId: user.id,
    ip: await clientIp(),
  });
  if (!payment) return failure(502, "PAYMENT_UNAVAILABLE");
  return { ...success, url: payment.url };
}
