import { randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { appEnv } from "../../playwright.config";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/security/password";

const PASSWORD = "uzun-bir-sifre";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: appEnv.DATABASE_URL }),
});

async function createUser(data: { username?: string | null; role?: "ADMIN" }) {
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

async function fillSignIn(page: Page, email: string) {
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Şifre", { exact: true }).fill(PASSWORD);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Giriş yap" })
    .click();
}

test.beforeAll(async () => {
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
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("profil düzenlenir, herkese açık sayfada görünür", async ({
  page,
  browser,
}) => {
  const user = await createUser({});
  await page.goto("/hesap");
  await expect(page).toHaveURL("/giris?sonra=%2Fhesap");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap");

  await page.getByLabel("Görünen ad").fill("Işık Çağrı");
  await page.getByLabel("Biyografi").fill("Birinci satır\n<b>ikinci</b>");
  await page.getByLabel("Bağlantılar").fill("http://guvensiz.com");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByLabel("Bağlantılar")).toBeFocused();
  await page.getByLabel("Bağlantılar").fill("https://ornek.com/ben");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Kaydedildi")).toBeVisible();

  const file = page.locator('input[type="file"]');
  await file.setInputFiles({
    name: "sahte.png",
    mimeType: "image/png",
    buffer: Buffer.from("görsel değil"),
  });
  await expect(page.getByText("Bu dosya okunamadı")).toBeVisible();
  // 1 MB'lık varsayılan sınırın üstünde, gerçek bir görsel.
  const noise = await sharp({
    create: {
      width: 900,
      height: 900,
      channels: 3,
      background: "black",
      noise: { type: "gaussian", mean: 128, sigma: 60 },
    },
  })
    .png()
    .toBuffer();
  expect(noise.length).toBeGreaterThan(1024 * 1024);
  await file.setInputFiles({
    name: "ben.png",
    mimeType: "image/png",
    buffer: noise,
  });
  await expect(page.getByText("Görselin güncellendi")).toBeVisible();

  // Giriş yapmamış bir ziyaretçi.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/yazar/${user.username}`);
  const main = visitor.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    "Işık Çağrı",
  );
  await expect(main.getByText("<b>ikinci</b>")).toBeVisible();
  await expect(main.getByRole("link")).toHaveAttribute(
    "rel",
    /nofollow.*noopener/,
  );
  expect(await visitor.content()).not.toContain(user.email);
  const src = await main.locator("img").getAttribute("src");
  const image = await visitor.request.get(src ?? "");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/webp");

  await page.goto(`/yazar/${user.username}`);
  await expect(
    page.getByRole("link", { name: "Profili düzenle" }),
  ).toBeVisible();
});

test("admin sayfası yalnızca admine açılır", async ({ page, browser }) => {
  const [reader, admin] = [
    await createUser({}),
    await createUser({ role: "ADMIN" }),
  ];
  await page.goto("/admin");
  await fillSignIn(page, reader.email);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
  const denied = await (await page.goto("/admin"))?.text();
  expect(denied).toContain("noindex");
  expect(denied).not.toContain("Yönetim araçları");
  await expect(page.getByRole("heading", { name: "Yönetim" })).toHaveCount(0);

  const adminPage = await (await browser.newContext()).newPage();
  await adminPage.goto("/admin");
  await fillSignIn(adminPage, admin.email);
  await expect(
    adminPage.getByRole("heading", { level: 1, name: "Yönetim" }),
  ).toBeVisible();
});

test("açık cihaz kapatılır, askıya alınan hesap hemen çıkar", async ({
  page,
  browser,
}) => {
  const user = await createUser({});
  const other = await (await browser.newContext()).newPage();
  for (const device of [other, page]) {
    await device.goto("/hesap/guvenlik");
    await fillSignIn(device, user.email);
    await expect(device).toHaveURL("/hesap/guvenlik");
    await expect(device.getByText("Bu cihaz")).toBeVisible();
  }
  await page
    .getByRole("button", { name: /oturumunu kapat/ })
    .first()
    .click();
  await expect(page.getByText("Oturum kapatıldı")).toBeVisible();
  await other.reload();
  await expect(other).toHaveURL(/\/giris/);

  await db.user.update({
    where: { id: user.id },
    data: { status: "SUSPENDED" },
  });
  await page.reload();
  await expect(page).toHaveURL(/\/giris/);
});

test("kullanıcı adı olmayan hesap adını seçer", async ({ page }) => {
  const user = await createUser({ username: null });
  const username = `Sec_${randomUUID().slice(0, 8)}`;
  await page.goto("/hesap");
  await fillSignIn(page, user.email);
  await page.getByLabel("Kullanıcı adı").fill(username);
  await page.getByRole("button", { name: "Kullanıcı adını kaydet" }).click();
  await expect(page.getByLabel("Kullanıcı adı")).toHaveCount(0);

  // Büyük harfli adres tek bir adrese yönlenir.
  await page.goto(`/yazar/${username}`);
  await expect(page).toHaveURL(`/yazar/${username.toLowerCase()}`);
});

test("olmayan profil ve görsel bulunamaz", async ({ request }) => {
  for (const path of ["/yazar/boyle_biri_yok", "/yazar/a%00b"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBeLessThan(500);
    expect(await response.text(), path).toContain("noindex");
  }
  for (const path of [
    `/api/avatars/${randomUUID()}.webp`,
    "/api/avatars/..%2Fgizli.webp",
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("şifre değişince diğer cihazlar kapanır", async ({ page, browser }) => {
  const user = await createUser({});
  const other = await (await browser.newContext()).newPage();
  for (const device of [other, page]) {
    await device.goto("/hesap/guvenlik");
    await fillSignIn(device, user.email);
    await expect(device.getByText("Bu cihaz")).toBeVisible();
  }

  const current = page.getByLabel("Mevcut şifre");
  await current.fill("yanlis-bir-sifre");
  await page.getByLabel("Yeni şifre").fill("yepyeni-bir-sifre");
  await page.getByRole("button", { name: "Şifreyi değiştir" }).click();
  await expect(page.getByText("Mevcut şifren hatalı.")).toBeVisible();

  await current.fill(PASSWORD);
  await page.getByRole("button", { name: "Şifreyi değiştir" }).click();
  await expect(page.getByText("Şifren değişti")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Bu cihaz")).toBeVisible();
  await other.reload();
  await expect(other).toHaveURL(/\/giris/);
});
