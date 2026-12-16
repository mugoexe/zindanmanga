import { expect, test } from "@playwright/test";

test("üst menü sayfaya götürür ve bulunulan sayfayı işaretler", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Ana menü" });
  await nav.getByRole("link", { name: "Keşfet" }).click();

  await expect(page).toHaveURL("/kesfet");
  await expect(page).toHaveTitle("Keşfet | Zindan");
  await expect(nav.getByRole("link", { name: "Keşfet" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("klavyeyle ilk durak içeriğe geç bağlantısıdır", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "İçeriğe geç" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#icerik")).toBeFocused();
});

test("tema cihaz ayarıyla açılır ve seçim hatırlanır", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);

  await page.getByRole("button", { name: "Açık veya koyu temaya geç" }).click();
  await expect(html).not.toHaveClass(/dark/);
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  expect(errors).toEqual([]);
});

test("geliştirici sayfası yayında açılmaz", async ({ page }) => {
  const response = await page.goto("/bilesenler");
  expect(response?.status()).toBe(404);
});

test.describe("mobil", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("menü açılır, sayfaya götürür ve kapanır", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menüyü aç" }).click();
    const menu = page.getByRole("dialog", { name: "Menü" });
    await menu.getByRole("link", { name: "Mağaza" }).click();

    await expect(page).toHaveURL("/magaza");
    await expect(menu).toBeHidden();
  });

  test("sayfalar yana taşmaz", async ({ page }) => {
    for (const path of ["/", "/kesfet", "/studyo"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
