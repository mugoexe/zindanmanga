import { AgeRating, EarningSource, Role } from "@/generated/prisma/enums";
import { chapterLock, type ChapterLock } from "@/lib/chapter-lock";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { recordEarning } from "@/server/earnings";
import { isStaff } from "@/server/guards";
import { publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";
import { getSettings } from "@/server/settings";
import { publicChapter } from "@/server/visibility";
import { spendTokens } from "@/server/wallet";

// Kilitli bölüme erişim ve jetonla açma. Erişim yalnızca sunucuda, istek
// anında denetlenir: kilitli bölümün metni ve görsel adresi hakkı olmayana
// hiç gönderilmez (istemcideki gizlemeye güvenilmez).

/** Aynı okur aynı bölüm için ikinci kez ücret ödemez (tekil hareket anahtarı). */
export const unlockKey = (chapterId: string, userId: string) =>
  `chapter:${chapterId}:${userId}`;

/**
 * Kilitli bölümü kimler okur: yazarı, moderasyon ekibi (şikâyet incelemesi
 * için) ve bölümü jetonla açmış okur. Açılan bölüm kalıcıdır; yazar sonradan
 * fiyatı ya da kilidi değiştirse de erişim sürer.
 */
export async function canReadLocked(
  user: Pick<CurrentUser, "id" | "role" | "twoFactorEnabled"> | null,
  chapterId: string,
  authorId: string,
): Promise<boolean> {
  if (!user) return false;
  if (user.id === authorId) return true;
  if (await isStaff(user, Role.MODERATOR, Role.EDITOR)) return true;
  const unlock = await db.chapterUnlock.findUnique({
    where: { userId_chapterId: { userId: user.id, chapterId } },
    select: { id: true },
  });
  return Boolean(unlock);
}

/**
 * Okur bölümü jetonla açar. `price`, okurun ekranda gördüğü fiyattır:
 * yazar arada fiyatı değiştirdiyse ücret alınmaz, okur yeni fiyatı görür.
 * Zaten açılmış, artık ücretsiz ya da yazarın kendi bölümü başarı sayılır.
 */
export async function unlockChapter(
  user: { id: string; adultConfirmedAt: Date | null },
  { chapterId, price }: { chapterId: string; price: number },
  now = Date.now(),
): Promise<ActionResult> {
  const chapter = await db.chapter.findFirst({
    where: { id: chapterId, ...publicChapter, work: publicWorkFilter },
    select: {
      unlockAt: true,
      unlockPrice: true,
      work: { select: { authorId: true, ageRating: true } },
    },
  });
  // Yaşı onaylanmamış hesap +18 bölümü göremez, açamaz da.
  if (
    !chapter ||
    (chapter.work.ageRating === AgeRating.AGE_18 && !user.adultConfirmedAt)
  ) {
    return failure(404, "NOT_FOUND");
  }
  const lock: ChapterLock | null = chapterLock(chapter, now);
  if (!lock || chapter.work.authorId === user.id) return success;
  if (lock.price === null) return failure(409, "CHAPTER_NOT_FOR_SALE");
  if (lock.price !== price) return failure(409, "UNLOCK_PRICE_CHANGED");

  const existing = await db.chapterUnlock.findUnique({
    where: { userId_chapterId: { userId: user.id, chapterId } },
    select: { id: true },
  });
  if (existing) return success;

  const { platformFeePercent } = await getSettings();
  const authorId = chapter.work.authorId;
  const result = await spendTokens({
    userId: user.id,
    amount: lock.price,
    key: unlockKey(chapterId, user.id),
    then: async (tx, walletTxId) => {
      const unlock = await tx.chapterUnlock.create({
        data: { userId: user.id, chapterId, price: lock.price!, walletTxId },
        select: { id: true },
      });
      // Okurun harcaması aynı işlemde yazarın kazancı olur.
      await recordEarning(tx, {
        authorId,
        source: EarningSource.UNLOCK,
        gross: lock.price!,
        feePercent: platformFeePercent,
        walletTxId,
        unlockId: unlock.id,
      });
    },
  });
  if (result.ok) return success;
  // Aynı anda gelen ikinci istek: ilki açtı, ikinci ücret alınmadı.
  if (result.reason === "DUPLICATE") return success;
  return failure(402, "INSUFFICIENT_TOKENS");
}

/** Okurun açtığı bölümler (veri dışa aktarımı için). */
export function listOwnUnlocks(userId: string) {
  return db.chapterUnlock.findMany({
    where: { userId },
    orderBy: { id: "asc" },
    select: {
      price: true,
      createdAt: true,
      chapter: {
        select: {
          number: true,
          title: true,
          work: { select: { title: true } },
        },
      },
    },
  });
}
