import { NotificationType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import {
  extendPremium,
  PREMIUM_MAX_DAYS,
  PREMIUM_PLANS,
  PREMIUM_REMIND_DAYS,
  type PremiumPlanId,
} from "@/lib/premium";
import { failure, success, type ActionResult } from "@/server/result";
import { spendTokens } from "@/server/wallet";

const DAY = 24 * 60 * 60 * 1000;

export const premiumKey = (userId: string, requestId: string) =>
  `premium:${userId}:${requestId}`;

/**
 * Okur jetonla premium süre alır. `price` ekranda görülen fiyattır: arada
 * değiştiyse ücret alınmaz. Aynı istek kimliği bir kez ücretlenir.
 */
export async function buyPremium(
  user: { id: string },
  input: { plan: PremiumPlanId; price: number; requestId: string },
  now = new Date(),
): Promise<ActionResult> {
  const plan = PREMIUM_PLANS[input.plan];
  if (plan.price !== input.price) return failure(409, "PREMIUM_PRICE_CHANGED");
  const result = await spendTokens({
    userId: user.id,
    amount: plan.price,
    key: premiumKey(user.id, input.requestId),
    then: async (tx, walletTxId) => {
      // Cüzdan satırı bu işlemde kilitli: aynı okurun eşzamanlı alımları
      // sırayla çalışır, okunan bitiş tarihi en son yazılandır.
      const { premiumUntil } = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { premiumUntil: true },
      });
      const { startsAt, endsAt } = extendPremium(premiumUntil, plan.days, now);
      if (endsAt.getTime() - now.getTime() > PREMIUM_MAX_DAYS * DAY) {
        throw new PremiumLimitError();
      }
      await tx.premiumPurchase.create({
        data: {
          userId: user.id,
          plan: input.plan,
          price: plan.price,
          days: plan.days,
          startsAt,
          endsAt,
          walletTxId,
        },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { premiumUntil: endsAt },
      });
    },
  }).catch((error: unknown) => {
    if (error instanceof PremiumLimitError)
      return { ok: false, reason: "LIMIT" } as const;
    throw error;
  });
  if (!result.ok) {
    if (result.reason === "DUPLICATE") return success;
    if (result.reason === "LIMIT") return failure(409, "PREMIUM_LIMIT");
    return failure(402, "INSUFFICIENT_TOKENS");
  }
  log.info("premium.bought", { userId: user.id, plan: input.plan });
  return success;
}

class PremiumLimitError extends Error {}

export async function listOwnPremium(userId: string) {
  return db.premiumPurchase.findMany({
    where: { userId },
    orderBy: { id: "desc" },
    take: 20,
    select: {
      id: true,
      plan: true,
      price: true,
      days: true,
      startsAt: true,
      endsAt: true,
      createdAt: true,
    },
  });
}

/**
 * Bitişe az kalan üyelere bir kez hatırlatma. Anahtar bitiş anını taşır:
 * okur yenilerse yeni bitiş için yeniden hatırlatılır, tekrar çalışma çift
 * bildirim üretmez.
 */
export async function remindPremiumEnding(now = new Date()): Promise<number> {
  const users = await db.user.findMany({
    where: {
      premiumUntil: {
        gt: now,
        lte: new Date(now.getTime() + PREMIUM_REMIND_DAYS * DAY),
      },
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true, premiumUntil: true },
    take: 500,
  });
  const { count } = await db.notification.createMany({
    data: users.map((user) => ({
      userId: user.id,
      type: NotificationType.PREMIUM_ENDING,
      key: `premium:${user.premiumUntil!.toISOString()}`,
    })),
    skipDuplicates: true,
  });
  if (count) log.info("premium.reminded", { count });
  return count;
}
