import { expect, test } from "@playwright/test";
import {
  createUser,
  db,
  fillSignIn,
  setUpTwoFactor,
  totp,
  routeWithOwnIp,
} from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("ekip iki aşamalı girişi kurmadan ekip ekranına giremez, kurunca kodla girer", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const mod = await createUser({ role: "MODERATOR" });
  await page.goto("/giris?sonra=/moderasyon");
  await fillSignIn(page, mod.email);
  await expect(page).toHaveURL("/hesap/guvenlik?iki-asama=gerekli");
  await expect(page.getByRole("alert").first()).toContainText(
    "önce iki aşamalı girişi kurmalısın",
  );
  const key = await setUpTwoFactor(page);
  await page.goto("/moderasyon");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Moderasyon",
  );
  const stored = await db.twoFactor.findFirstOrThrow({
    where: { userId: mod.id },
  });
  // Gizli anahtar açık hâliyle saklanmaz.
  expect(stored.secret).not.toContain(key);

  // Yeni cihaz: şifre yetmez, kod sorulur. Yanlış kod reddedilir.
  const other = await (await browser.newContext()).newPage();
  await routeWithOwnIp(other, "**/api/auth/two-factor/**");
  await other.goto("/giris?sonra=/moderasyon");
  await fillSignIn(other, mod.email);
  const main = other.getByRole("main");
  const code = main.getByLabel("Uygulamadaki 6 haneli kod");
  await expect(code).toBeFocused();
  const wrong = String((Number(totp(key)) + 1) % 1_000_000).padStart(6, "0");
  await code.fill(wrong);
  await main.getByRole("button", { name: "Giriş yap" }).click();
  await expect(main.getByRole("alert")).toContainText("Kod hatalı");
  await code.fill(totp(key));
  await main.getByRole("button", { name: "Giriş yap" }).click();
  await expect(other).toHaveURL("/moderasyon");
});

test("sıradan okurdan iki aşamalı giriş istenmez, isterse açabilir", async ({
  page,
}) => {
  const user = await createUser({});
  await page.goto("/giris");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/");
  await setUpTwoFactor(page);
});
