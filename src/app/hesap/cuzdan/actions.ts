"use server";

import { clientIp } from "@/lib/security/client-ip";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { tokenPurchaseSchema } from "@/lib/validators/wallet";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import { startTokenPurchase } from "@/server/token-purchases";

export async function buyTokensAction(
  input: unknown,
): Promise<ActionResult & { url?: string }> {
  const user = await requireUser("/hesap/cuzdan");
  const parsed = tokenPurchaseSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60 * 60, max: 10 };
  if (!(await consumeRateLimit(`tokens:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  return startTokenPurchase(user, parsed.data, await clientIp());
}
