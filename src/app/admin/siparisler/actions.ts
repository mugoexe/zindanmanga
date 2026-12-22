"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import { shipSchema, statusChangeSchema } from "@/lib/validators/orders";
import { invoiceSchema, rejectReturnSchema } from "@/lib/validators/returns";
import { attachInvoice } from "@/server/invoices";
import { approveReturn, rejectReturn } from "@/server/returns";
import { requireStaff } from "@/server/guards";
import { cancelOrder, setOrderStatus, shipOrder } from "@/server/order-admin";
import { clientIp } from "@/lib/security/client-ip";
import { refundOrder } from "@/server/refunds";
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
  if (to === "CANCELLED") return done(await cancelOrder(user.id, id.data));
  if (to === "REFUNDED") {
    return done(await refundOrder(user.id, id.data, await clientIp()));
  }
  return done(await setOrderStatus(user.id, id.data, to));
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

export async function approveReturnAction(
  requestId: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(requestId);
  if (!id.success) return INVALID;
  return done(await approveReturn(user.id, id.data, await clientIp()));
}

export async function rejectReturnAction(
  requestId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(requestId);
  const parsed = rejectReturnSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  return done(await rejectReturn(user.id, id.data, parsed.data.note));
}

export async function attachInvoiceAction(
  orderId: unknown,
  data: FormData,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(orderId);
  const parsed = invoiceSchema.safeParse({ number: data.get("number") });
  const file = z.instanceof(File).safeParse(data.get("file"));
  if (!id.success || !parsed.success || !file.success) return INVALID;
  return done(
    await attachInvoice(user.id, id.data, parsed.data.number, file.data),
  );
}
