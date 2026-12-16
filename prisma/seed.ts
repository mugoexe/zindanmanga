import { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { assertLocalDatabase } from "@/lib/security/local-database";
import { hashPassword } from "@/lib/security/password";

// example.com gerçek kişilere ait olamayacak, örneklere ayrılmış bir alan adıdır.
const users = [
  { username: "yonetici", name: "Yönetici", role: Role.ADMIN },
  { username: "moderator", name: "Moderatör", role: Role.MODERATOR },
  { username: "deniz_yazar", name: "Deniz", role: Role.AUTHOR },
  { username: "okur_bir", name: "Birinci Okur", role: Role.READER },
  { username: "okur_iki", name: "İkinci Okur", role: Role.READER },
];

async function main(): Promise<void> {
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV);

  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD tanımlı değil.");

  for (const { username, name, role } of users) {
    const email = `${username}@example.com`;
    // Yeniden çalıştırılabilir: var olan hesap örnek hâline döner.
    const user = await db.user.upsert({
      where: { email },
      update: { username, name, role, emailVerified: true },
      create: { email, username, name, role, emailVerified: true },
    });
    const key = { providerId: "credential", accountId: user.id };
    const hash = await hashPassword(password);
    await db.account.upsert({
      where: { providerId_accountId: key },
      update: { password: hash },
      create: { ...key, userId: user.id, password: hash },
    });
  }
  console.log(`${users.length} örnek kullanıcı hazır.`);
}

try {
  await main();
} finally {
  await db.$disconnect();
}
