// Canlı yedeğinden staging'e yüklenecek kişisel verisiz kopya.
// Yalnızca scripts/db-sanitize.sh'in açtığı geçici veritabanında çalışır:
//   pnpm db:sanitize <yedek.dump>
// Kişiyi tanıtan ya da hesaba giriş sağlayan her alan silinir veya sabit bir
// değerle değiştirilir. Herkese açık içerik (eser, bölüm, yorum) korunur.

import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

const BATCH = 500;
export const MASKED_DOMAIN = "example.invalid";
const MASKED = "[maskelendi]";
const MASKED_ADDRESS = {
  fullName: "Deneme Alıcı",
  phone: "5000000000",
  city: "İstanbul",
  district: "Kadıköy",
  line: "Deneme Mah. 1. Sok. No: 1",
  postalCode: null,
};

export interface SanitizeReport {
  users: number;
  deleted: Record<string, number>;
}

/** Kişisel veriyi siler ya da maskeler. Hepsi tek işlemde; yarım kalmaz. */
export async function sanitizeDatabase(
  db: PrismaClient,
): Promise<SanitizeReport> {
  return db.$transaction(
    async (tx) => {
      // Giriş sağlayan her şey: parola özetleri, OAuth belirteçleri,
      // oturumlar, doğrulama kodları, 2FA sırları.
      const deleted = {
        session: (await tx.session.deleteMany()).count,
        account: (await tx.account.deleteMany()).count,
        verification: (await tx.verification.deleteMany()).count,
        twoFactor: (await tx.twoFactor.deleteMany()).count,
      };

      const users = await tx.user.findMany({
        select: { id: true },
        orderBy: { id: "asc" },
      });
      for (let i = 0; i < users.length; i += BATCH) {
        await Promise.all(
          users.slice(i, i + BATCH).map(({ id }, j) => {
            const short = id.replace(/-/g, "").slice(-16);
            return tx.user.update({
              where: { id },
              data: {
                email: `k-${short}@${MASKED_DOMAIN}`,
                username: `k_${short}`,
                name: `Kullanıcı ${i + j + 1}`,
                image: null,
                twoFactorEnabled: false,
              },
            });
          }),
        );
      }
      await tx.profile.updateMany({ data: { bio: null, links: [] } });

      await tx.address.updateMany({
        data: { label: "Ev", ...MASKED_ADDRESS },
      });
      await tx.order.updateMany({
        data: {
          contactEmail: `siparis@${MASKED_DOMAIN}`,
          addressSnapshot: MASKED_ADDRESS,
          paymentRef: null,
          paymentToken: null,
          paymentItems: Prisma.DbNull,
          invoiceKey: null,
        },
      });
      await tx.tokenPurchase.updateMany({
        data: {
          contactEmail: `odeme@${MASKED_DOMAIN}`,
          paymentRef: null,
          paymentToken: null,
        },
      });
      await tx.shipment.updateMany({ data: { trackingNo: "DENEME" } });

      // Özel yazışma niteliğindeki metinler.
      await tx.copyrightClaim.updateMany({
        data: {
          claimantName: "Deneme Başvuran",
          claimantEmail: `telif@${MASKED_DOMAIN}`,
          evidence: MASKED,
          original: MASKED,
        },
      });
      await tx.returnRequest.updateMany({
        data: { details: null, decisionNote: null },
      });
      await tx.appeal.updateMany({ data: { text: MASKED } });
      await tx.report.updateMany({ data: { details: null } });
      await tx.tip.updateMany({ data: { message: null } });
      // AuditLog, ModerationAction, Payout ve cüzdan hareketleri tetikleyiciyle
      // değiştirilemez; kişi iletişim bilgisi taşımazlar, oldukları gibi kalır.

      return { users: users.length, deleted };
    },
    { timeout: 10 * 60_000 },
  );
}

/** Maskelemeden sonra gerçek e-posta kalmadığını doğrular. */
export async function leftoverEmails(db: PrismaClient): Promise<number> {
  const suffix = `@${MASKED_DOMAIN}`;
  const counts = await Promise.all([
    db.user.count({ where: { NOT: { email: { endsWith: suffix } } } }),
    db.order.count({ where: { NOT: { contactEmail: { endsWith: suffix } } } }),
    db.tokenPurchase.count({
      where: { NOT: { contactEmail: { endsWith: suffix } } },
    }),
    db.copyrightClaim.count({
      where: { NOT: { claimantEmail: { endsWith: suffix } } },
    }),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  const name = new URL(url).pathname.slice(1);
  // Asıl ya da staging veritabanında yanlışlıkla çalışmasın.
  if (!/_maskeleme_\d+$/.test(name)) {
    console.error(
      "Yalnızca db-sanitize.sh'in açtığı geçici veritabanında çalışır.",
    );
    process.exit(2);
  }
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    const report = await sanitizeDatabase(db);
    const leftover = await leftoverEmails(db);
    if (leftover > 0) {
      console.error(`HATA: ${leftover} kayıtta gerçek e-posta kaldı.`);
      process.exit(1);
    }
    const removed = Object.entries(report.deleted)
      .map(([table, count]) => `${table} ${count}`)
      .join(", ");
    console.log(`Maskelendi: ${report.users} kullanıcı; silinen: ${removed}`);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("sanitize-db.ts")) {
  main().catch((error: unknown) => {
    console.error("Hata:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
