"use server";

import { consumeRateLimit } from "@/lib/security/rate-limit";
import { payoutRequestSchema } from "@/lib/validators/payouts";
import { requireUser } from "@/server/guards";
import { requestPayout } from "@/server/payouts";
import { failure, type ActionResult } from "@/server/result";

export async function requestPayoutAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo/kazanc");
  const parsed = payoutRequestSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60 * 60, max: 5 };
  if (!(await consumeRateLimit(`payouts:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  return requestPayout(user, parsed.data);
}
