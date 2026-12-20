import { db } from "@/lib/db";

/** Eseri olan kullanıcı silinemediği için önce eserler silinir. */
export async function resetDatabase(): Promise<void> {
  // Karar kaydı silinemez (tetikleyici). Test veritabanında TRUNCATE ile boşalır.
  await db.$executeRawUnsafe(
    'TRUNCATE "ModerationAction", "Appeal", "Report", "AuditLog", "Announcement", "BlockedTerm", "SiteSetting", "CopyrightClaim" CASCADE',
  );
  await db.work.deleteMany();
  await db.tag.deleteMany();
  await db.user.deleteMany();
  // Sayfa silmeleri tetikleyiciyle buraya satır yazar.
  await db.storageGarbage.deleteMany();
}
