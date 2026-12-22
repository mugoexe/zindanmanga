"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import {
  licenseSchema,
  newVariantSchema,
  productSchema,
  productStatusSchema,
  variantSchema,
} from "@/lib/validators/shop";
import { requireStaff } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import {
  addProductImage,
  addVariant,
  clearLicense,
  createProduct,
  recordLicense,
  removeProductImage,
  setProductStatus,
  setVariantArchived,
  updateProduct,
  updateVariant,
} from "@/server/shop-admin";

// Mağaza yöneticisi ve admin. Rol, izinli IP ve iki aşamalı giriş ister.

const INVALID = failure(400, "INVALID_INPUT");
const uuid = z.uuid();
const LIST = "/admin/magaza";

const staff = () => requireStaff(LIST, Role.SHOP_MANAGER);

async function done<T extends ActionResult>(
  result: T,
  productId?: string,
): Promise<T> {
  if (!result.error) {
    revalidatePath(LIST);
    if (productId) revalidatePath(`${LIST}/${productId}`);
  }
  return result;
}

export async function createProductAction(
  input: unknown,
): Promise<ActionResult & { id?: string }> {
  const user = await staff();
  const values = productSchema.safeParse(input);
  if (!values.success) return INVALID;
  return done(await createProduct(user.id, values.data));
}

export async function updateProductAction(
  productId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  const values = productSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(await updateProduct(user.id, id.data, values.data), id.data);
}

export async function recordLicenseAction(
  productId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  const values = licenseSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(
    await recordLicense(user.id, id.data, values.data.reference),
    id.data,
  );
}

export async function clearLicenseAction(
  productId: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  if (!id.success) return INVALID;
  return done(await clearLicense(user.id, id.data), id.data);
}

export async function setProductStatusAction(
  productId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  const values = productStatusSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(
    await setProductStatus(user.id, id.data, values.data.status),
    id.data,
  );
}

export async function addVariantAction(
  productId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  const values = newVariantSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(await addVariant(user.id, id.data, values.data), id.data);
}

export async function updateVariantAction(
  productId: unknown,
  variantId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const product = uuid.safeParse(productId);
  const id = uuid.safeParse(variantId);
  const values = variantSchema.safeParse(input);
  if (!product.success || !id.success || !values.success) return INVALID;
  return done(await updateVariant(user.id, id.data, values.data), product.data);
}

export async function setVariantArchivedAction(
  productId: unknown,
  variantId: unknown,
  archived: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const product = uuid.safeParse(productId);
  const id = uuid.safeParse(variantId);
  const flag = z.boolean().safeParse(archived);
  if (!product.success || !id.success || !flag.success) return INVALID;
  return done(
    await setVariantArchived(user.id, id.data, flag.data),
    product.data,
  );
}

export async function addProductImageAction(
  productId: unknown,
  data: FormData,
): Promise<ActionResult> {
  const user = await staff();
  const id = uuid.safeParse(productId);
  const file = z.instanceof(File).safeParse(data.get("file"));
  if (!id.success || !file.success) return INVALID;
  return done(await addProductImage(user.id, id.data, file.data), id.data);
}

export async function removeProductImageAction(
  productId: unknown,
  imageId: unknown,
): Promise<ActionResult> {
  const user = await staff();
  const product = uuid.safeParse(productId);
  const id = uuid.safeParse(imageId);
  if (!product.success || !id.success) return INVALID;
  return done(await removeProductImage(user.id, id.data), product.data);
}
