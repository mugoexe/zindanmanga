import { db } from "@/lib/db";
import { log } from "@/lib/log";

/** Silinen hesap bu kadar gün içinde girişle geri açılır, sonra kalıcı silinir. */
export const GRACE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const graceStart = (now: Date) =>
  new Date(now.getTime() - GRACE_DAYS * DAY_MS);

/**
 * Bekleme süresindeki hesabı geri açar. Süre dolduysa false döner. Eserlerin
 * önbelleği birkaç dakikada kendiliğinden tazelenir (auth yolu next/cache'e
 * bağlanmasın diye burada etiket silinmez).
 */
export async function restoreAccount(userId: string): Promise<boolean> {
  const { count } = await db.user.updateMany({
    where: {
      id: userId,
      purgedAt: null,
      deletedAt: { gte: graceStart(new Date()) },
    },
    data: { deletedAt: null },
  });
  if (count > 0) log.info("account.restored", { userId });
  return count > 0;
}
