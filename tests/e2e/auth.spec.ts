import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Redis } from "ioredis";
import { simpleParser } from "mailparser";
import { SMTPServer } from "smtp-server";
import { SMTP_PORT } from "../../playwright.config";

// Testin kendi posta kutusu: uygulama gerçek SMTP üzerinden buraya gönderir.
const inbox: { to: string; text: string }[] = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ["STARTTLS"],
  onData(stream, session, callback) {
    simpleParser(stream).then((mail) => {
      inbox.push({
        to: session.envelope.rcptTo[0]?.address ?? "",
        text: mail.text ?? "",
      });
      callback();
    }, callback);
  },
});

async function nextLink(to: string): Promise<string> {
  let link = "";
  await expect(() => {
    const index = inbox.findIndex((mail) => mail.to === to);
    expect(index).toBeGreaterThanOrEqual(0);
    const [mail] = inbox.splice(index, 1);
    link = /https?:\S+/.exec(mail?.text ?? "")?.[0] ?? "";
  }).toPass({ timeout: 10_000 });
  return link;
}

test.beforeAll(async () => {
  await new Promise<void>((resolve) => smtp.listen(SMTP_PORT, resolve));
  // Önceki çalıştırmaların deneme sayaçları kalmasın (0 dışı test veritabanı).
  const redis = new Redis(process.env.TEST_REDIS_URL ?? "");
  await redis.flushdb();
  await redis.quit();
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => smtp.close(() => resolve()));
});

test("kayıt, doğrulama, giriş, şifre sıfırlama ve çıkış", async ({ page }) => {
  test.setTimeout(90_000);
  const username = `okur_${randomUUID().slice(0, 8)}`;
  const email = `${username}@example.com`;
  const heading = page.getByRole("heading", { level: 1 });
  const menu = page.getByRole("button", { name: "Hesap menüsü" });

  async function signIn(password: string) {
    await page.goto("/giris");
    await page.getByLabel("E-posta").fill(email);
    await page.getByLabel("Şifre", { exact: true }).fill(password);
    await page
      .getByRole("main")
      .getByRole("button", { name: "Giriş yap" })
      .click();
  }

  await page.goto("/kayit");
  await page.getByLabel("Kullanıcı adı").fill(username);
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Şifre", { exact: true }).fill("ilk-uzun-sifre");
  await page.getByRole("button", { name: "Kayıt ol" }).click();
  // Sunucu jetonu Cloudflare'e sorar, dış ağ yavaş olabilir.
  await expect(heading).toHaveText("E-postanı kontrol et", {
    timeout: 20_000,
  });

  // Doğrulamadan giriş olmaz, yeni bağlantı gelir.
  await nextLink(email);
  await signIn("ilk-uzun-sifre");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Önce e-postanı doğrula",
  );
  await page.goto(await nextLink(email));
  await expect(heading).toHaveText("E-postan doğrulandı");

  await signIn("ilk-uzun-sifre");
  await expect(menu).toBeVisible();
  await expect(page).toHaveURL("/");

  await page.goto("/sifremi-unuttum");
  await page.getByLabel("E-posta").fill(email);
  await page.getByRole("button", { name: "Bağlantı gönder" }).click();
  await expect(heading).toHaveText("E-postanı kontrol et");
  const resetLink = await nextLink(email);
  await page.goto(resetLink);
  await page.getByLabel("Yeni şifre").fill("ikinci-uzun-sifre");
  await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
  await expect(heading).toHaveText("Şifren değişti");

  // Sıfırlama açık oturumu kapatır, bağlantı ikinci kez çalışmaz.
  await page.goto("/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Giriş yap" }),
  ).toBeVisible();
  await page.goto(resetLink);
  await expect(heading).toHaveText("Bağlantı geçersiz");

  await signIn("ilk-uzun-sifre");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "E-posta veya şifre hatalı.",
  );
  await signIn("ikinci-uzun-sifre");
  await menu.click();
  await page.getByRole("menuitem", { name: "Çıkış yap" }).click();
  await expect(menu).toBeHidden();
});

test("hatalı alanı açıklar ve odaklar", async ({ page }) => {
  await page.goto("/giris");
  const email = page.getByLabel("E-posta");
  await email.fill("gecersiz");
  await email.press("Enter");

  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription(
    "Geçerli bir e-posta adresi yaz.",
  );
});

test("Google anahtarı yokken düğmesi görünmez", async ({ page }) => {
  await page.goto("/giris");
  await expect(page.getByLabel("E-posta")).toBeVisible();
  await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
});

test("sayfanın kodu yüklenmeden form gönderilemez, şifre adrese düşmez", async ({
  page,
}) => {
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.goto("/giris");
  await page.getByLabel("E-posta").fill("deniz@example.com");
  const password = page.getByLabel("Şifre", { exact: true });
  await password.fill("adrese-dusmemeli");
  await expect(
    page.getByRole("main").getByRole("button", { name: "Giriş yap" }),
  ).toBeDisabled();
  await password.press("Enter");
  await expect(page).toHaveURL("/giris");
});
