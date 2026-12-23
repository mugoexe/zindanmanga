import { sendNotification, WebPushError } from "web-push";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import type { PushSubscriptionInput } from "@/lib/validators/push";
import { success, type ActionResult } from "@/server/result";

// Tarayıcı bildirimi (Web Push). Site içi bildirimin yanında gider; yalnızca
// yeni bölüm için. Anahtarlar tanımlı değilse hiçbir şey gönderilmez.

/** Kişi başına en çok bu kadar tarayıcı; fazlası en eskiden silinir. */
const MAX_PER_USER = 10;
const CONCURRENCY = 10;
/** Tarayıcı kapalıysa servis bildirimi bu kadar saniye saklar. */
const TTL = 24 * 60 * 60;

export interface PushMessage {
  title: string;
  body: string;
  /** Tıklanınca açılacak site içi yol. */
  url: string;
  /** Aynı etiketli bildirim öncekinin yerine geçer. */
  tag: string;
}

/** Tarayıcıya verilen açık anahtar; null ise tarayıcı bildirimi kapalıdır. */
export function pushPublicKey(): string | null {
  return env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
    ? env.VAPID_PUBLIC_KEY
    : null;
}

/** Tarayıcı başka bir hesapla yeniden abone olursa abonelik ona geçer. */
export async function savePushSubscription(
  userId: string,
  input: PushSubscriptionInput,
): Promise<ActionResult> {
  const keys = { p256dh: input.keys.p256dh, auth: input.keys.auth };
  await db.$transaction(async (tx) => {
    await tx.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { userId, endpoint: input.endpoint, ...keys },
      update: { userId, ...keys, createdAt: new Date() },
    });
    const extra = await tx.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: MAX_PER_USER,
      select: { id: true },
    });
    if (extra.length > 0)
      await tx.pushSubscription.deleteMany({
        where: { id: { in: extra.map(({ id }) => id) } },
      });
  });
  return success;
}

/** Yalnızca kendi aboneliğini siler. */
export async function deletePushSubscription(
  userId: string,
  endpoint: string,
): Promise<ActionResult> {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return success;
}

/**
 * Kişilerin bütün tarayıcılarına gönderir, gönderilen sayısını döner. Servis
 * aboneliğin bittiğini söylerse (404, 410) satır silinir.
 */
export async function sendPush(
  userIds: string[],
  message: PushMessage,
): Promise<number> {
  const publicKey = pushPublicKey();
  if (!publicKey || userIds.length === 0) return 0;
  const vapidDetails = {
    subject: env.VAPID_SUBJECT!,
    publicKey,
    privateKey: env.VAPID_PRIVATE_KEY!,
  };
  const subscriptions = await db.pushSubscription.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  const payload = JSON.stringify(message);
  const gone: string[] = [];
  let sent = 0;
  for (let i = 0; i < subscriptions.length; i += CONCURRENCY) {
    await Promise.all(
      subscriptions.slice(i, i + CONCURRENCY).map(async (row) => {
        try {
          await sendNotification(
            {
              endpoint: row.endpoint,
              keys: { p256dh: row.p256dh, auth: row.auth },
            },
            payload,
            { vapidDetails, TTL, timeout: 10_000, urgency: "normal" },
          );
          sent += 1;
        } catch (error) {
          const status =
            error instanceof WebPushError ? error.statusCode : undefined;
          if (status === 404 || status === 410) gone.push(row.id);
          // Uç adresi kişiyi tanıtabilir, günlüğe yalnızca servis yazılır.
          else
            log.warn("push.failed", {
              status,
              host: new URL(row.endpoint).hostname,
            });
        }
      }),
    );
  }
  if (gone.length > 0)
    await db.pushSubscription.deleteMany({ where: { id: { in: gone } } });
  return sent;
}
