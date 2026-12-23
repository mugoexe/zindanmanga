"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { promoSchema } from "@/lib/validators/admin";
import { requireStaff } from "@/server/guards";
import { createPromo, endPromo } from "@/server/promos";
import { failure, type ActionResult } from "@/server/result";

const PATH = "/admin/tanitimlar";

/** Yalnızca yönetici (requireStaff rolsüz çağrıda ADMIN ister). */
export async function createPromoAction(input: unknown): Promise<ActionResult> {
  const admin = await requireStaff(PATH);
  const values = promoSchema.safeParse(input);
  if (!values.success) return failure(400, "INVALID_INPUT");
  const result = await createPromo(admin, values.data);
  if (!result.error) revalidatePath(PATH);
  return result;
}

export async function endPromoAction(input: unknown): Promise<ActionResult> {
  const admin = await requireStaff(PATH);
  const id = z.uuid().safeParse(input);
  if (!id.success) return failure(400, "INVALID_INPUT");
  const result = await endPromo(admin, id.data);
  if (!result.error) revalidatePath(PATH);
  return result;
}
