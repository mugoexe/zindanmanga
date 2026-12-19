"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteAccountSchema,
  profileSchema,
  usernameSchema,
} from "@/lib/validators/account";
import { closeAccount } from "@/server/account";
import { removeAvatar, setAvatar } from "@/server/avatar";
import { requireUser } from "@/server/guards";
import { chooseUsername, updateProfile } from "@/server/profile";
import { failure, success, type ActionResult } from "@/server/result";
import { expireAuthor } from "@/server/work-cache";
import { revokeOtherSessions, revokeSession } from "@/server/sessions";
import { recordAudit } from "@/lib/audit";

// Hangi kullanıcının değişeceği istemciden alınmaz, hep oturumdan gelir.
// Burada revalidatePath("/", "layout") kullanılmaz: bütün eserlerin önbelleğini
// siler. refresh() yalnızca bu kişinin ekranını yeniler.

const INVALID = failure(400, "INVALID_INPUT");

export async function updateProfileAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap");
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const result = await updateProfile(user.id, parsed.data);
  refresh();
  expireAuthor(user.id);
  return result;
}

export async function chooseUsernameAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap");
  const parsed = usernameSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const result = await chooseUsername(user.id, parsed.data.username);
  refresh();
  return result;
}

export async function setAvatarAction(data: FormData): Promise<ActionResult> {
  const user = await requireUser("/hesap");
  const parsed = z.instanceof(File).safeParse(data.get("file"));
  if (!parsed.success) return INVALID;
  const result = await setAvatar(user.id, parsed.data);
  refresh();
  expireAuthor(user.id);
  return result;
}

export async function removeAvatarAction(): Promise<ActionResult> {
  const user = await requireUser("/hesap");
  const result = await removeAvatar(user.id);
  refresh();
  expireAuthor(user.id);
  return result;
}

export async function revokeSessionAction(id: unknown): Promise<ActionResult> {
  const user = await requireUser("/hesap/guvenlik");
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return INVALID;
  await revokeSession(user.id, parsed.data);
  revalidatePath("/hesap/guvenlik");
  return success;
}

export async function revokeOtherSessionsAction(): Promise<ActionResult> {
  const user = await requireUser("/hesap/guvenlik");
  await revokeOtherSessions(user.id, user.sessionId);
  revalidatePath("/hesap/guvenlik");
  return success;
}

/** İki aşamalı giriş açılınca öteki cihazlar yeniden ve kodla girmeli. */
export async function twoFactorEnabledAction(): Promise<ActionResult> {
  const user = await requireUser("/hesap/guvenlik");
  if (!user.twoFactorEnabled) return failure(409, "NOT_ENABLED");
  await revokeOtherSessions(user.id, user.sessionId);
  await recordAudit(user.id, "TWO_FACTOR_ENABLED", "USER", user.id);
  revalidatePath("/hesap/guvenlik");
  return success;
}

/** Hesabı siler (30 gün içinde girişle geri açılır). Oturum da kapanır. */
export async function deleteAccountAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/veriler");
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const result = await closeAccount(user.id, parsed.data.password);
  if (!result.error) expireAuthor(user.id);
  return result;
}
