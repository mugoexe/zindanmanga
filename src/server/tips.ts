import {
  AgeRating,
  EarningSource,
  NotificationType,
  ReportTarget,
  UserStatus,
} from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { recordEarning } from "@/server/earnings";
import { isMuted } from "@/server/moderation-rules";
import { publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";
import { getSettings } from "@/server/settings";
import { spendTokens } from "@/server/wallet";

// Okurdan yazara jetonla bahşiş. Jeton düşümü, bahşiş, yazar kazancı ve
// bildirim aynı işlemde yazılır. İstemcinin ürettiği istek kimliği hareket
// anahtarına girer: aynı form iki kez gönderilse de ücret bir kez alınır.

export const tipKey = (senderId: string, requestId: string) =>
  `tip:${senderId}:${requestId}`;

export async function sendTip(
  sender: {
    id: string;
    adultConfirmedAt: Date | null;
    mutedUntil?: Date | null;
  },
  input: {
    workId: string;
    amount: number;
    message: string | null;
    requestId: string;
  },
): Promise<ActionResult> {
  const work = await db.work.findFirst({
    where: { id: input.workId, ...publicWorkFilter },
    select: { id: true, slug: true, authorId: true, ageRating: true },
  });
  if (
    !work ||
    (work.ageRating === AgeRating.AGE_18 && !sender.adultConfirmedAt)
  ) {
    return failure(404, "NOT_FOUND");
  }
  if (work.authorId === sender.id) return failure(409, "TIP_SELF");

  const message = input.message?.trim() || null;
  // Susturulan okur bahşiş gönderebilir ama mesaj yazamaz.
  if (message && isMuted(sender)) return failure(403, "MUTED");
  const screened = message ? await checkTexts([message]) : null;
  if (screened === "BLOCK") return BLOCKED;

  const { platformFeePercent } = await getSettings();
  let tipId: string | undefined;
  const result = await spendTokens({
    userId: sender.id,
    amount: input.amount,
    key: tipKey(sender.id, input.requestId),
    then: async (tx, walletTxId) => {
      const tip = await tx.tip.create({
        data: {
          senderId: sender.id,
          authorId: work.authorId,
          workId: work.id,
          amount: input.amount,
          message,
          walletTxId,
        },
        select: { id: true },
      });
      tipId = tip.id;
      await recordEarning(tx, {
        authorId: work.authorId,
        source: EarningSource.TIP,
        gross: input.amount,
        feePercent: platformFeePercent,
        walletTxId,
        tipId: tip.id,
      });
      // Hesabı kapanmış yazara bildirim yazılmaz.
      const author = await tx.user.count({
        where: {
          id: work.authorId,
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
      });
      if (author > 0) {
        await tx.notification.create({
          data: {
            userId: work.authorId,
            type: NotificationType.TIP,
            key: `tip:${tip.id}`,
            actorId: sender.id,
            workId: work.id,
            tipId: tip.id,
          },
        });
      }
    },
  });
  if (!result.ok) {
    // Aynı istek ikinci kez geldi: ilki işlendi, ikinci ücret alınmadı.
    if (result.reason === "DUPLICATE") return success;
    return failure(402, "INSUFFICIENT_TOKENS");
  }
  if (screened === "REVIEW" && tipId && message) {
    // Mesaj yazara gider; filtre işaretlediyse gönderen incelemeye düşer.
    await flagForReview({
      type: ReportTarget.USER,
      id: sender.id,
      ownerId: sender.id,
      snapshot: message,
      path: `/eser/${work.slug}`,
    });
  }
  log.info("tips.sent", { tipId, amount: input.amount });
  return success;
}
