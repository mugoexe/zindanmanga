import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Redis } from "ioredis";
import { simpleParser } from "mailparser";
import { SMTPServer } from "smtp-server";
import { SMTP_PORT } from "../../playwright.config";
import { db } from "./helpers";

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
  // Yalnızca sayaçlar: koşut çalışan testlerin okuma kayıtları silinmesin.
  const counters = await redis.keys("rl:*");
  if (counters.length > 0) await redis.del(counters);
  await redis.quit();
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => smtp.close(() => resolve()));
  await db.$disconnect();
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

// Faz 2 kabul senaryosu: her adım arayüzden, hazır veri kullanılmadan yapılır.
test("iki yeni üye: biri yazıp yayımlar, diğeri okur ve kaldığı yere döner", async ({
  browser,
}) => {
  test.setTimeout(120_000);

  async function signUp(prefix: string) {
    const page = await (await browser.newContext()).newPage();
    const username = `${prefix}_${randomUUID().slice(0, 8)}`;
    const email = `${username}@example.com`;
    await page.goto("/kayit");
    await page.getByLabel("Kullanıcı adı").fill(username);
    await page.getByLabel("E-posta").fill(email);
    await page.getByLabel("Şifre", { exact: true }).fill("ilk-uzun-sifre");
    await page.getByRole("button", { name: "Kayıt ol" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "E-postanı kontrol et",
      { timeout: 20_000 },
    );
    await page.goto(await nextLink(email));
    await page.goto("/giris?sonra=/studyo");
    await page.getByLabel("E-posta").fill(email);
    await page.getByLabel("Şifre", { exact: true }).fill("ilk-uzun-sifre");
    await page
      .getByRole("main")
      .getByRole("button", { name: "Giriş yap" })
      .click();
    await expect(page).toHaveURL("/studyo");
    return { page, username };
  }

  const { page: author, username } = await signUp("yazar");
  const title = `Uzun Kış ${randomUUID().slice(0, 6)}`;
  await author.getByRole("link", { name: "Yeni eser" }).click();
  await author.getByLabel("Biçim").selectOption("Novel");
  await author.getByRole("textbox", { name: "Eserin adı" }).fill(title);
  await author.getByLabel("Tür", { exact: true }).selectOption("Fantastik");
  await author.getByLabel("Yaş sınıfı").selectOption("Genel izleyici");
  await author.getByLabel(/Bu eser bana ait ve özgün/).check();
  await author.getByRole("button", { name: "Eseri oluştur" }).click();
  await author.getByRole("button", { name: "Yeni bölüm" }).click();
  await author.getByRole("textbox", { name: "Bölümün adı" }).fill("İlk Kar");
  const body = author.getByRole("textbox", { name: "Bölüm metni" });
  await body.click();
  for (let i = 1; i <= 40; i++) {
    await author.keyboard.insertText(
      `Satır ${i}. ${"Kar durmadan yağıyordu. ".repeat(8)}`,
    );
    await author.keyboard.press("Enter");
  }
  await author.getByRole("button", { name: "Yayımla" }).click();
  await author.getByRole("button", { name: "Hemen yayımla" }).click();
  await expect(author.getByText("Bu bölüm yayında.")).toBeVisible();

  // Okur eseri yazarın sayfasından bulur.
  const { page: reader } = await signUp("okur");
  const main = reader.getByRole("main");
  await reader.goto(`/yazar/${username}`);
  await main.getByRole("link", { name: title }).click();
  const counted = reader.waitForResponse("**/api/views");
  await main.getByRole("link", { name: "Okumaya başla" }).click();
  await expect(main.getByText("Satır 1.")).toBeVisible();
  expect((await counted).status()).toBe(200);

  const saved = reader.waitForResponse(
    (response) =>
      response.url().endsWith("/api/progress") &&
      (response.request().postDataJSON() as { position: number }).position >
        350,
  );
  await main
    .getByText("Satır 20.")
    .evaluate((element) => element.scrollIntoView());
  expect((await saved).status()).toBe(200);

  await reader.goto("/kutuphane");
  await main.getByRole("link", { name: `${title}: devam et` }).click();
  await expect(
    reader.getByText("Kaldığın yerden devam ediyorsun"),
  ).toBeVisible();
  await expect(main.getByText("Satır 21.")).toBeInViewport();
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
