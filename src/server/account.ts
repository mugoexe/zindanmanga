import { ProductStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import tr from "@/messages/tr.json";
import { graceStart } from "@/server/account-restore";
import { discardImage } from "@/server/images";
import { log } from "@/lib/log";
import { verifyPassword } from "@/lib/security/password";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, success, type ActionResult } from "@/server/result";

/**
 * Hesabı siler: profil ve eserler hemen gizlenir, bütün oturumlar sona erer.
 * GRACE_DAYS içinde giriş yapılırsa hesap geri açılır (account-restore.ts),
 * süre dolunca purgeClosedAccounts kişisel veriyi kalıcı siler.
 */
export async function closeAccount(
  userId: string,
  password: string,
): Promise<ActionResult> {
  const limit = { window: 15 * 60, max: 5 };
  if (!(await consumeRateLimit(`close-account:${userId}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }

  const account = await db.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });
  // Yalnızca Google ile giren önce bir şifre belirler.
  if (!account?.password) return failure(409, "PASSWORD_NOT_SET");
  if (!(await verifyPassword(account.password, password))) {
    return failure(400, "INVALID_PASSWORD");
  }

  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { deletedAt: new Date() },
    }),
    db.session.deleteMany({ where: { userId } }),
    db.pushSubscription.deleteMany({ where: { userId } }),
  ]);
  log.info("account.closed", { userId });
  return success;
}

const AVATAR_PREFIX = "/api/avatars/";

/**
 * Bekleme süresi dolan hesapların kişisel verisini kalıcı siler. Satır kalır:
 * moderasyon kararları ve yönetim kayıtları ona bağlıdır, ama kimseyi tanıtmaz.
 */
export async function purgeClosedAccounts(now: Date): Promise<number> {
  const users = await db.user.findMany({
    where: { deletedAt: { lt: graceStart(now) }, purgedAt: null },
    select: { id: true, email: true, image: true },
    orderBy: { deletedAt: "asc" },
    take: 20,
  });
  for (const user of users) await purgeUser(user, now);
  return users.length;
}

async function purgeUser(
  user: { id: string; email: string; image: string | null },
  now: Date,
): Promise<void> {
  const userId = user.id;
  const covers = await db.work.findMany({
    where: { authorId: userId, coverKey: { not: null } },
    select: { coverKey: true },
  });
  await db.$transaction([
    // Eser giderse ürünü satıştan kalkar, bağı ve yazar onayı silinir. Ürün
    // satırı kalır: geçmiş siparişler ona bağlıdır.
    db.product.updateMany({
      where: { work: { authorId: userId }, status: ProductStatus.PUBLISHED },
      data: { status: ProductStatus.ARCHIVED },
    }),
    db.product.updateMany({
      where: { OR: [{ work: { authorId: userId } }, { licensedById: userId }] },
      data: {
        workId: null,
        licensedById: null,
        licensedAt: null,
        licenseReference: null,
      },
    }),
    // Bölümler, metinler, sürümler ve esere bağlı her şey birlikte gider.
    db.work.deleteMany({ where: { authorId: userId } }),
    db.address.deleteMany({ where: { userId } }),
    db.cart.deleteMany({ where: { userId } }),
    // Yanıtı olan yorum, okurun kendi silmesindeki gibi boş bir yer tutucu kalır.
    db.comment.updateMany({
      where: { userId, deletedAt: null },
      data: { body: "", isSpoiler: false, deletedAt: now },
    }),
    db.rating.deleteMany({ where: { userId } }),
    db.reaction.deleteMany({ where: { userId } }),
    db.libraryItem.deleteMany({ where: { userId } }),
    db.readingProgress.deleteMany({ where: { userId } }),
    db.readingDay.deleteMany({ where: { userId } }),
    db.readingList.deleteMany({ where: { ownerId: userId } }),
    db.follow.deleteMany({ where: { OR: [{ userId }, { authorId: userId }] } }),
    db.notification.deleteMany({
      where: { OR: [{ userId }, { actorId: userId }] },
    }),
    db.notificationSettings.deleteMany({ where: { userId } }),
    db.profile.deleteMany({ where: { userId } }),
    db.twoFactor.deleteMany({ where: { userId } }),
    db.session.deleteMany({ where: { userId } }),
    db.account.deleteMany({ where: { userId } }),
    db.verification.deleteMany({ where: { identifier: user.email } }),
    db.user.update({
      where: { id: userId },
      data: {
        name: tr.account.data.deletedName,
        email: `silinmis-${userId}@zindan.invalid`,
        emailVerified: false,
        username: null,
        image: null,
        adultConfirmedAt: null,
        adultRejectedAt: null,
        mutedUntil: null,
        premiumUntil: null,
        twoFactorEnabled: false,
        purgedAt: now,
      },
    }),
  ]);
  for (const { coverKey } of covers) {
    if (coverKey) await discardImage("covers", coverKey);
  }
  if (user.image?.startsWith(AVATAR_PREFIX)) {
    await discardImage("avatars", user.image.slice(AVATAR_PREFIX.length));
  }
  log.info("account.purged", { userId });
}
