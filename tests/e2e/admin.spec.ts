import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("yönetici rol verir, duyuru yayımlar; okur yönetime giremez", async ({
  browser,
  page,
}) => {
  test.setTimeout(60_000);
  const [admin, user] = await Promise.all([
    createUser({ role: "ADMIN" }),
    createUser({}),
  ]);
  const { page: a, main } = await openAsStaff(browser, admin.email, "/admin");
  await expect(main.getByText("açık şikâyet")).toBeVisible();

  await a.goto(`/admin/kullanicilar?q=${user.username}`);
  await main.getByRole("link", { name: "Deniz" }).click();
  await expect(main.getByText(user.email)).toBeVisible();
  await main.getByLabel("Rol").selectOption("Moderatör");
  await main.getByRole("button", { name: "Rolü kaydet" }).click();
  await expect(a.getByText("Rol güncellendi")).toBeVisible();
  await expect(main.getByText("Rol değişti")).toBeVisible();

  const text = `Bakım ${randomUUID().slice(0, 6)}`;
  await a.goto("/admin/duyurular");
  await main.getByLabel("Bağlantı (isteğe bağlı)").fill("//kotu.example");
  await main.getByLabel("Duyuru metni").fill(text);
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(main.getByText("Site içi yol veya https")).toBeVisible();
  await main.getByLabel("Bağlantı (isteğe bağlı)").fill("/kesfet");
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(a.getByText("Duyuru yayımlandı")).toBeVisible();

  await page.goto("/");
  const banner = page.getByRole("complementary", { name: "Duyuru" });
  await expect(banner.getByRole("link", { name: text })).toHaveAttribute(
    "href",
    "/kesfet",
  );

  await a
    .getByRole("listitem")
    .filter({ hasText: text })
    .getByRole("button", { name: "Kaldır" })
    .click();
  await expect(a.getByText("Duyuru kaldırıldı")).toBeVisible();
  await page.reload();
  await expect(page.getByText(text)).toHaveCount(0);

  // Yeni moderatör kurmadan ekip ekranına giremez; okur yönetimi hiç göremez.
  const reader = await (await browser.newContext()).newPage();
  await reader.goto("/giris?sonra=/admin");
  await fillSignIn(reader, user.email);
  await expect(reader.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );
  await reader.goto("/moderasyon");
  await expect(reader).toHaveURL("/hesap/guvenlik?iki-asama=gerekli");
});
