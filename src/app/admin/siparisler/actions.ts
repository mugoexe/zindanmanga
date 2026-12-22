"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import { shipSchema, statusChangeSchema } from "@/lib/validators/orders";
import { requireStaff } from "@/server/guards";
import { cancelOrder, setOrderStatus, shipOrder } from "@/server/order-admin";
import { failure, type ActionResult } from "@/server/result";

// Mağaza yöneticisi ve admin. Rol, izinli IP ve iki aşamalı giriş ister.

const INVALID = failure(400, "INVALID_INPUT");
const uuid = z.uuid();
const LIST = "/admin/siparisler";

const staff = () => requireStaff(LIST, Role.SHOP_MANAGER);

function done(result: ActionResult): ActionResult {
  if (!result.error) {
    revalidatePath(LIST, "layout");
    revalidatePath("/hesap/siparisler", "layout");
  }
  return result;
}

export async function changeOrderStatusAction(
  orderId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(orderId);
  const parsed = statusChangeSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  const { to } = parsed.data;
  return done(
    to === "CANCELLED"
      ? await cancelOrder(user.id, id.data)
      : await setOrderStatus(user.id, id.data, to),
  );
}

export async function shipOrderAction(
  orderId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(orderId);
  const parsed = shipSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  return done(await shipOrder(user.id, id.data, parsed.data));
}
