import { randomInt, randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { type Page } from "@playwright/test";
import { appEnv } from "../../playwright.config";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/security/password";

export const PASSWORD = "uzun-bir-sifre";
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: appEnv.DATABASE_URL }),
});

export async function createUser(data: {
  username?: string | null;
  role?: "ADMIN" | "EDITOR" | "MODERATOR";
}) {
  const unique = `u_${randomUUID().slice(0, 8)}`;
  const user = await db.user.create({
    data: {
      name: "Deniz",
      email: `${unique}@example.com`,
      username: unique,
      emailVerified: true,
      ...data,
    },
  });
  await db.account.create({
    data: {
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    },
  });
  return user;
}

export async function fillSignIn(page: Page, email: string) {
  // Testler koşut çalışır, aynı IP'den sayılırsa giriş sınırına takılırlar.
  const ip = [10, randomInt(256), randomInt(256), randomInt(1, 255)].join(".");
  await page.route(
    "**/api/auth/sign-in/email",
    (route) =>
      route.continue({
        headers: { ...route.request().headers(), "x-forwarded-for": ip },
      }),
    // Yakalama açık kaldıkça tarayıcı önbelleği kapalıdır, sayfalar yavaşlar.
    { times: 1 },
  );
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Şifre", { exact: true }).fill(PASSWORD);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Giriş yap" })
    .click();
}

export async function createBucket(): Promise<void> {
  const storage = new S3Client({
    endpoint: appEnv.STORAGE_ENDPOINT,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: appEnv.STORAGE_ACCESS_KEY,
      secretAccessKey: appEnv.STORAGE_SECRET_KEY,
    },
  });
  await storage
    .send(new CreateBucketCommand({ Bucket: appEnv.STORAGE_BUCKET }))
    .catch((error: Error) => {
      if (!error.name.startsWith("BucketAlready")) throw error;
    });
}
