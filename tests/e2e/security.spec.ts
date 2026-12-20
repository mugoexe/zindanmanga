import { expect, test } from "@playwright/test";

test("güvenlik başlıkları her yanıtta var", async ({ request }) => {
  for (const path of ["/", "/giris", "/api/auth/get-session", "/yok"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["content-security-policy"], path).not.toContain("eval");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["strict-transport-security"], path).toBeTruthy();
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

test("CSP sayfaların hiçbir parçasını engellemez", async ({ page }) => {
  const blocked: string[] = [];
  // Yakalanan ihlaller konsola düşmez, bu yüzden olayın kendisi dinlenir.
  await page.exposeFunction("onBlocked", (text: string) => blocked.push(text));
  await page.addInitScript(`
    addEventListener("securitypolicyviolation", (event) =>
      window.onBlocked(event.violatedDirective + " " + event.blockedURI));
  `);
  for (const path of ["/", "/kesfet", "/giris", "/sifremi-unuttum", "/yok"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  // Kayıtta Cloudflare bileşeni de yüklenir.
  await page.goto("/kayit");
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(
    /.+/,
    { timeout: 15_000 },
  );
  expect(blocked).toEqual([]);
});

test("olmayan adres Türkçe 404 verir", async ({ page }) => {
  expect((await page.goto("/boyle-bir-sayfa-yok"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );
  await page
    .getByRole("main")
    .getByRole("link", { name: "Ana sayfaya dön" })
    .click();
  await expect(page).toHaveURL("/");
});

test("metin araması dakikada 60 kez, sonra uyarı", async ({ request }) => {
  // Koşut testlerle karışmasın diye bu teste özgü IP.
  const ip = `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
  const search = (q: string) =>
    request.get(`/kesfet?q=${q}`, { headers: { "x-forwarded-for": ip } });
  const limited = "Çok sık arama yaptın";
  for (let i = 0; i < 60; i++) {
    expect(
      await (await search(`deniz${i}`)).text(),
      `arama ${i}`,
    ).not.toContain(limited);
  }
  expect(await (await search("deniz")).text()).toContain(limited);
  // Aramasız gezinme sınırlanmaz.
  const browse = await request.get("/kesfet", {
    headers: { "x-forwarded-for": ip },
  });
  expect(await browse.text()).not.toContain(limited);
});
