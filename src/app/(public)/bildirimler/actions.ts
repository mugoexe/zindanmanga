"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { readUnsubscribeToken } from "@/lib/security/unsubscribe-token";
import { notificationSettingsSchema } from "@/lib/validators/notifications";
import {
  pushEndpointSchema,
  pushSubscriptionSchema,
} from "@/lib/validators/push";
import { turnOffDigest } from "@/server/digest";
import { follow, unfollow } from "@/server/follows";
import { requireUser } from "@/server/guards";
import { markRead, saveNotificationSettings } from "@/server/notifications";
import { deletePushSubscription, savePushSubscription } from "@/server/push";
import { failure, success, type ActionResult } from "@/server/result";

const INVALID = failure(400, "INVALID_INPUT");

const targetSchema = z.object({
  kind: z.enum(["work", "author"]),
  id: z.uuid(),
});

export async function setFollowAction(
  target: unknown,
  isFollowing: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const place = targetSchema.safeParse(target);
  const value = z.boolean().safeParse(isFollowing);
  if (!place.success || !value.success) return INVALID;
  const result = value.data
    ? await follow(user, place.data)
    : await unfollow(user.id, place.data);
  refresh();
  return result;
}

/** Kimlik verilmezse hepsi okundu olur. */
export async function markReadAction(id?: unknown): Promise<ActionResult> {
  const user = await requireUser("/bildirimler");
  const parsed = z.uuid().optional().safeParse(id);
  if (!parsed.success) return INVALID;
  const result = await markRead(user.id, parsed.data);
  refresh();
  return result;
}

export async function saveNotificationSettingsAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/bildirimler");
  const parsed = notificationSettingsSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const result = await saveNotificationSettings(user.id, parsed.data);
  refresh();
  return result;
}

/** Giriş istemez, yetki e-postadaki imzalı anahtardır. */
export async function turnOffDigestAction(
  token: unknown,
): Promise<ActionResult> {
  const userId = readUnsubscribeToken(token);
  if (!userId) return INVALID;
  await turnOffDigest(userId);
  return success;
}

export async function savePushSubscriptionAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/bildirimler");
  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return savePushSubscription(user.id, parsed.data);
}

export async function deletePushSubscriptionAction(
  endpoint: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/bildirimler");
  const parsed = pushEndpointSchema.safeParse(endpoint);
  if (!parsed.success) return INVALID;
  return deletePushSubscription(user.id, parsed.data);
}
