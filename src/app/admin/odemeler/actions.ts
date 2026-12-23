"use server";

import { revalidatePath } from "next/cache";
import { payoutReviewSchema } from "@/lib/validators/payouts";
import { requireStaff } from "@/server/guards";
import { reviewPayout } from "@/server/payouts";
import { failure, type ActionResult } from "@/server/result";

/** Yalnızca yönetici (requireStaff rolsüz çağrıda ADMIN ister). */
export async function reviewPayoutAction(
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/odemeler");
  const parsed = payoutReviewSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const result = await reviewPayout(admin.id, parsed.data);
  if (!result.error) revalidatePath("/admin/odemeler");
  return result;
}
