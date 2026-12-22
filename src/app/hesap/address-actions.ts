"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addressSchema } from "@/lib/validators/address";
import {
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
} from "@/server/addresses";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";

const PATH = "/hesap/adresler";
const INVALID = failure(400, "INVALID_INPUT");
const uuid = z.uuid();

function done(result: ActionResult): ActionResult {
  if (!result.error) revalidatePath(PATH);
  return result;
}

export async function createAddressAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const values = addressSchema.safeParse(input);
  if (!values.success) return INVALID;
  return done(await createAddress(user.id, values.data));
}

export async function updateAddressAction(
  addressId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const id = uuid.safeParse(addressId);
  const values = addressSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(await updateAddress(user.id, id.data, values.data));
}

export async function setDefaultAddressAction(
  addressId: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const id = uuid.safeParse(addressId);
  if (!id.success) return INVALID;
  return done(await setDefaultAddress(user.id, id.data));
}

export async function deleteAddressAction(
  addressId: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const id = uuid.safeParse(addressId);
  if (!id.success) return INVALID;
  return done(await deleteAddress(user.id, id.data));
}
