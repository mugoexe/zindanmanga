import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { verifyPassword } from "@/lib/security/password";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, success, type ActionResult } from "@/server/result";

/**
 * Hesabı kapatır: profil gizlenir, bütün oturumlar sona erer, yeniden giriş
 * yapılamaz. Veri silinmez. Bekleme süresi, kişisel verinin kalıcı silinmesi ve
 * ekranı Faz 4'te gelir.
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
  ]);
  log.info("account.closed", { userId });
  return success;
}
