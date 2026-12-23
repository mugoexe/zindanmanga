"use server";

import { consumeRateLimit } from "@/lib/security/rate-limit";
import { tipSchema } from "@/lib/validators/wallet";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import { sendTip } from "@/server/tips";

export async function sendTipAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser("/hesap/cuzdan");
  const parsed = tipSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60 * 60, max: 30 };
  if (!(await consumeRateLimit(`tips:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  return sendTip(user, parsed.data);
}
