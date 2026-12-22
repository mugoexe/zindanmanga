import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { appEnv } from "../../playwright.config";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/security/password";

export const PASSWORD = "uzun-bir-sifre";
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: appEnv.DATABASE_URL }),
});

export async function createUser(data: {
  username?: string | null;
  role?: "ADMIN" | "EDITOR" | "MODERATOR" | "SHOP_MANAGER";
}) {
  const unique = `u_${randomUUID().slice(0, 8)}`;
  const user = await db.user.create({
    data: {
      name: "Deniz",
      email: `${unique}@example.com`,
      username: unique,
      emailVerified: true,
      // Yerleşik hesap: yeni hesap sınırları (ilk 3 gün) ayrı testte denenir.
      createdAt: new Date(Date.now() - 10 * 86_400_000),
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

/** Bu sayfanın `pattern` isteklerine kendine özgü bir IP verir. */
export async function routeWithOwnIp(
  page: Page,
  pattern: string,
): Promise<void> {
  const ip = [10, randomInt(256), randomInt(256), randomInt(1, 255)].join(".");
  await page.route(pattern, (route) =>
    route.continue({
      headers: { ...route.request().headers(), "x-forwarded-for": ip },
    }),
  );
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

const storage = new S3Client({
  endpoint: appEnv.STORAGE_ENDPOINT,
  region: "auto",
  forcePathStyle: true,
  credentials: {
    accessKeyId: appEnv.STORAGE_ACCESS_KEY,
    secretAccessKey: appEnv.STORAGE_SECRET_KEY,
  },
});

/** Depoya doğrudan dosya koyar (worker'ın ürettiği dosyaların yerine). */
export async function putFile(
  Key: string,
  Body: Buffer,
  ContentType: string,
): Promise<void> {
  await storage.send(
    new PutObjectCommand({
      Bucket: appEnv.STORAGE_BUCKET,
      Key,
      Body,
      ContentType,
    }),
  );
}

export async function createBucket(): Promise<void> {
  await storage
    .send(new CreateBucketCommand({ Bucket: appEnv.STORAGE_BUCKET }))
    .catch((error: Error) => {
      if (!error.name.startsWith("BucketAlready")) throw error;
    });
}

/** Doğrulama uygulamalarının ürettiği kod (RFC 6238, 30 saniye, 6 hane). */
export function totp(base32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of base32.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0xf;
  const value = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

/** Açık oturumda iki aşamalı girişi kurar, anahtarı döndürür. */
export async function setUpTwoFactor(page: Page): Promise<string> {
  // Koşut testler aynı IP'den gelir, iki aşamalı giriş sınırına takılmasınlar.
  await routeWithOwnIp(page, "**/api/auth/two-factor/**");
  await page.goto("/hesap/guvenlik");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Kur" }).click();
  await main.getByLabel("Şifren").fill(PASSWORD);
  await main.getByRole("button", { name: "Devam" }).click();
  const key = (await main.locator("code").textContent()) ?? "";
  await main.getByLabel("Uygulamadaki 6 haneli kod").fill(totp(key));
  await main.getByRole("button", { name: "Doğrula ve aç" }).click();
  await main.getByRole("button", { name: "Kaydettim" }).click();
  await expect(main.getByText("Açık", { exact: true })).toBeVisible();
  return key;
}

/** Ekipten biri: girer, iki aşamalı girişi kurar ve `path` sayfasını açar. */
export async function openAsStaff(
  browser: Browser,
  email: string,
  path: string,
) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/giris?sonra=/hesap/guvenlik");
  await fillSignIn(page, email);
  await expect(page).toHaveURL("/hesap/guvenlik");
  await setUpTwoFactor(page);
  await page.goto(path);
  await expect(page).toHaveURL(path);
  return { page, main: page.getByRole("main") };
}

const HEIGHT = 1600;
const WIDTHS = [720, 1080];

/** Worker'ın ürettiği gibi: sürüm başına webp ve avif, içerikten türeyen ad. */
export async function storedPage(
  chapterId: string,
  position: number,
  color: string,
) {
  const page = await db.chapterPage.create({
    data: {
      chapterId,
      position,
      sourceKey: `yuklemeler/${chapterId}/${position}`,
      contentType: "image/png",
      bytes: 1000,
    },
  });
  const variants = [];
  for (const width of WIDTHS) {
    const height = Math.round((HEIGHT * width) / 720);
    const base = sharp({
      create: { width, height, channels: 3, background: color },
    });
    const name = `sayfalar/${page.id}/0-${width}-${randomBytes(8).toString("hex")}`;
    await putFile(
      `${name}.webp`,
      await base.clone().webp().toBuffer(),
      "image/webp",
    );
    await putFile(
      `${name}.avif`,
      await base.clone().avif().toBuffer(),
      "image/avif",
    );
    variants.push({
      width,
      height,
      webp: `${name}.webp`,
      avif: `${name}.avif`,
    });
  }
  const segments = [
    {
      width: 720,
      height: HEIGHT,
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      variants,
    },
  ];
  await db.chapterPage.update({
    where: { id: page.id },
    data: { status: "READY", width: 720, height: HEIGHT, segments },
  });
  return page.id;
}
