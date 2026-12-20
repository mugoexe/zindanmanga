import { expect, test } from "@playwright/test";

test("başlangıç sayfası okur ve yazar yollarını gösterir", async ({ page }) => {
  await page.goto("/baslangic");
  await expect(
    page.getByRole("heading", { level: 1, name: "Zindan’a hoş geldin" }),
  ).toBeVisible();
  const genres = page.getByRole("navigation", { name: "Türler" });
  const first = genres.getByRole("link").first();
  const href = await first.getAttribute("href");
  expect(href).toMatch(/^\/kesfet\?tur=[a-z0-9-]+$/);
  await first.click();
  await expect(page).toHaveURL(href ?? "");
  await page.goto("/baslangic");
  await expect(
    page.getByRole("link", { name: "Stüdyoya git" }),
  ).toHaveAttribute("href", "/studyo");
});

test("SSS soruları klavyeyle açılır, yapılandırılmış veri var", async ({
  page,
}) => {
  await page.goto("/sss");
  const question = page.getByText("Okumak için üye olmam gerekiyor mu?");
  const answer = page.getByText("Eserleri üye olmadan okuyabilirsin", {
    exact: false,
  });
  await expect(answer).toBeHidden();
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(answer).toBeVisible();
  const data = await page
    .locator('script[type="application/ld+json"]')
    .textContent();
  expect(JSON.parse(data ?? "{}")).toMatchObject({ "@type": "FAQPage" });
});

test("alt bilgide SSS, doğrulama sonrası giriş başlangıca döner", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "SSS" }),
  ).toHaveAttribute("href", "/sss");
  await page.goto("/e-posta-dogrulandi");
  await expect(
    page.getByRole("link", { name: "Giriş yap ve başla" }),
  ).toHaveAttribute("href", "/giris?sonra=%2Fbaslangic");
});
