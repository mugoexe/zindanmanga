import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("hak sahibi bildirir, moderatör kaldırır, yazar karşı bildirimle geri getirir", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const [author, mod, mod2] = await Promise.all([
    createUser({}),
    createUser({ role: "MODERATOR" }),
    createUser({ role: "MODERATOR" }),
  ]);
  const now = new Date();
  const title = `Kopya ${randomUUID().slice(0, 6)}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title,
      slug: `kopya-${randomUUID()}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
    },
  });
  const path = `/eser/${work.slug}`;

  // Misafir, eser sayfasındaki bağlantıdan forma gelir; adres dolu gelir.
  await page.goto(path);
  await page.getByRole("link", { name: "Telif ihlali mi? Bildir" }).click();
  const main = page.getByRole("main");
  await expect(main.getByLabel(/Zindan adresi/)).toHaveValue(path);
  await main.getByLabel("Adın soyadın veya kurum adı").fill("Örnek Yayınevi");
  await main.getByLabel("E-posta adresin").fill("hak@example.com");
  await main
    .getByLabel("Asıl eserin nerede yayımlandı?")
    .fill("ISBN 978-0-00-000000-0");
  await main.getByRole("button", { name: "Bildirimi gönder" }).click();
  await expect(main.getByText("Açıklama 20-4000 karakter")).toBeVisible();
  await main
    .getByLabel("Açıklama ve kanıtlar")
    .fill("İlk üç bölüm kitabımızdan birebir kopyalanmış.");
  await main.getByLabel(/Hak sahibi veya onun adına/).check();
  await main.getByRole("button", { name: "Bildirimi gönder" }).click();
  await expect(main.getByRole("status")).toContainText("Bildirimin alındı");

  const m = await openAsStaff(browser, mod.email, "/moderasyon/telif");
  const row = m.main.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("link", { name: "İncele" }).click();
  await expect(m.main.getByText("İlk üç bölüm kitabımızdan")).toBeVisible();
  await m.main
    .getByLabel("Karar", { exact: true })
    .selectOption("İçeriği kaldır");
  await m.main
    .getByLabel(/gösterilecek açıklama/)
    .fill("Kopya olduğu doğrulandı.");
  await m.main.getByRole("button", { name: "Kararı uygula" }).click();
  await expect(m.page).toHaveURL("/moderasyon/telif");
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sayfa bulunamadı",
  );

  // Yazar karşı bildirimde bulunur.
  const a = await (await browser.newContext()).newPage();
  await a.goto("/giris?sonra=/hesap/kararlar");
  await fillSignIn(a, author.email);
  const am = a.getByRole("main");
  await expect(am.getByText("Kopya olduğu doğrulandı.")).toBeVisible();
  await am.getByRole("button", { name: "Karşı bildirim gönder" }).click();
  const counter = `Sözleşmem ekte ${randomUUID().slice(0, 6)}`;
  await am.getByLabel("Karşı bildirimin").fill(counter);
  await am.getByRole("button", { name: "İtirazı gönder" }).click();
  await expect(am.getByText("İtirazın inceleniyor")).toBeVisible();

  const m2 = await openAsStaff(browser, mod2.email, "/moderasyon/itirazlar");
  const item = m2.main.getByRole("listitem").filter({ hasText: counter });
  await item
    .getByLabel("Karar", { exact: true })
    .selectOption("Kabul et, kararı geri al");
  await item
    .getByLabel("Kişiye gösterilecek açıklama")
    .fill("Hak sahibi yazar.");
  await item.getByRole("button", { name: "Uygula" }).click();
  await expect(m2.page.getByText("İtiraz sonuçlandı")).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
});
