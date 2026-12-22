import { db } from "@/lib/db";

/** Eseri olan kullanıcı silinemediği için önce eserler silinir. */
export async function resetDatabase(): Promise<void> {
  // Karar kaydı silinemez (tetikleyici). Test veritabanında TRUNCATE ile boşalır.
  // Mağaza: sipariş kullanıcıyı, ürün eseri tutar (Restrict); önce onlar gider.
  await db.$executeRawUnsafe(
    'TRUNCATE "ModerationAction", "Appeal", "Report", "AuditLog", "Announcement", "BlockedTerm", "SiteSetting", "CopyrightClaim", "Order", "Product", "Coupon", "Cart", "Address" CASCADE',
  );
  await db.work.deleteMany();
  await db.tag.deleteMany();
  await db.user.deleteMany();
  // Sayfa silmeleri tetikleyiciyle buraya satır yazar.
  await db.storageGarbage.deleteMany();
}
