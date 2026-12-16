import { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { assertLocalDatabase } from "@/lib/security/local-database";
import { hashPassword } from "@/lib/security/password";

// example.com gerçek kişilere ait olamayacak, örneklere ayrılmış bir alan adıdır.
const users = [
  { username: "yonetici", displayName: "Yönetici", role: Role.ADMIN },
  { username: "moderator", displayName: "Moderatör", role: Role.MODERATOR },
  { username: "deniz_yazar", displayName: "Deniz", role: Role.AUTHOR },
  { username: "okur_bir", displayName: "Birinci Okur", role: Role.READER },
  { username: "okur_iki", displayName: "İkinci Okur", role: Role.READER },
];

async function main(): Promise<void> {
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV);

  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD tanımlı değil.");

  for (const { username, displayName, role } of users) {
    const email = `${username}@example.com`;
    const passwordHash = await hashPassword(password);
    // Yeniden çalıştırılabilir: var olan hesap örnek hâline döner.
    await db.user.upsert({
      where: { email },
      update: { username, role, passwordHash },
      create: {
        email,
        username,
        role,
        passwordHash,
        emailVerified: new Date(),
        profile: { create: { displayName } },
      },
    });
  }
  console.log(`${users.length} örnek kullanıcı hazır.`);
}

try {
  await main();
} finally {
  await db.$disconnect();
}
