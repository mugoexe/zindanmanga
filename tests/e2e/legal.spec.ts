import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, PASSWORD } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("çerez bildirimi kapanınca kalır, yasal sayfalar bağlantılı", async ({
  page,
}) => {
  // Bildirim sunucuda çizilir: sonradan belirip sayfayı aşağı itmez.
  const html = await (await page.request.get("/")).text();
  expect(html).toContain('id="cerez-bildirimi"');
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  const notice = page.getByRole("complementary", { name: "Çerez bildirimi" });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Anladım" }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(notice).toBeHidden();
  // Kapatıldığını sayfa boyanmadan önce betik bilir; uyuşmazlık hatası yok.
  expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);

  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Gizlilik" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Gizlilik politikası",
  );
  await page
    .getByRole("navigation", { name: "Yasal metinler" })
    .getByRole("link", { name: "Saklama ve imha politikası" })
    .click();
  await expect(
    page.getByText("Kapanmış şikâyetlerin içerik kopyası"),
  ).toBeVisible();

  await page.goto("/kayit");
  const form = page.getByRole("main");
  await expect(
    form.getByRole("link", { name: "Kullanım şartlarını" }),
  ).toHaveAttribute("href", "/yasal/kullanim-sartlari");
  await expect(
    form.getByRole("link", { name: "Aydınlatma metnini" }),
  ).toBeVisible();
});

test("verilerini indirir, hesabını siler, 30 gün içinde girişle geri açar", async ({
  page,
}) => {
  const user = await createUser({});
  await page.goto("/giris?sonra=/hesap/veriler");
  await fillSignIn(page, user.email);
  const main = page.getByRole("main");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    main.getByRole("link", { name: "Verilerimi indir" }).click(),
  ]);
  const data = JSON.parse(await readFile(await download.path(), "utf8")) as {
    user: { email: string };
  };
  expect(data.user.email).toBe(user.email);

  await main.getByRole("button", { name: "Hesabımı sil" }).click();
  await expect(main.getByText("Silmeyi onaylamalısın.")).toBeVisible();
  await main.getByLabel("Şifren").fill(PASSWORD);
  await main.getByLabel(/kalıcı olarak silineceğini anlıyorum/).check();
  await main.getByRole("button", { name: "Hesabımı sil" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Giriş yap" }),
  ).toBeVisible();
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt,
  ).not.toBeNull();
  await page.goto(`/yazar/${user.username}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );

  await page.goto("/giris?sonra=/hesap");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap");
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt,
  ).toBeNull();
});
