"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { returnRequestSchema } from "@/lib/validators/returns";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import { requestReturn } from "@/server/returns";

const numberSchema = z.number().int().positive().max(2_147_483_647);

export async function requestReturnAction(
  orderNumber: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/siparisler");
  const number = numberSchema.safeParse(orderNumber);
  const parsed = returnRequestSchema.safeParse(input);
  if (!number.success || !parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60 * 60, max: 10 };
  if (!(await consumeRateLimit(`return:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  const result = await requestReturn(user.id, number.data, parsed.data);
  if (!result.error) {
    revalidatePath(`/hesap/siparisler/${number.data}`);
    revalidatePath("/admin/siparisler", "layout");
  }
  return result;
}
