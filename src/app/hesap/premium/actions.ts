"use server";

import { consumeRateLimit } from "@/lib/security/rate-limit";
import { premiumSchema } from "@/lib/validators/wallet";
import { requireUser } from "@/server/guards";
import { buyPremium } from "@/server/premium";
import { failure, type ActionResult } from "@/server/result";

export async function buyPremiumAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser("/hesap/premium");
  const parsed = premiumSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60 * 60, max: 10 };
  if (!(await consumeRateLimit(`premium:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  return buyPremium(user, parsed.data);
}
