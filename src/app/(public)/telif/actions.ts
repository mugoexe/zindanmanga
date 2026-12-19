"use server";

import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/session";
import { claimSchema } from "@/lib/validators/copyright";
import { submitClaim } from "@/server/copyright";
import { failure, type ActionResult } from "@/server/result";

/** Giriş istemez. Kötüye kullanıma karşı IP ve e-posta başına sınırlıdır. */
export async function submitClaimAction(
  input: unknown,
): Promise<ActionResult & { claimId?: string }> {
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  return submitClaim(parsed.data, await getCurrentUser(), ip);
}
