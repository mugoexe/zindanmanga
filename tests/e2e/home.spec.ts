import { expect, test } from "@playwright/test";

test("ana sayfa Türkçe olarak açılır", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect(page).toHaveTitle("Zindan");
  await expect(
    page.getByRole("heading", { level: 1, name: "Zindan" }),
  ).toBeVisible();
});
