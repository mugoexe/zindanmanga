import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("okur esere puan verir, değiştirir ve siler", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const [author, user, ...others] = await Promise.all(
    [1, 2, 3, 4].map(() => createUser({})),
  );
  if (!author || !user) throw new Error("Kullanıcı oluşmadı");
  const now = new Date();
  const slug = `pusula-${randomUUID()}`;
  await db.work.create({
    data: {
      authorId: author.id,
      title: "Kırık Pusula",
      slug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "",
          status: "PUBLISHED",
          publishedAt: now,
          text: {
            create: {
              content: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Kısa bölüm." }],
                  },
                ],
              },
            },
          },
        },
      },
      ratings: {
        create: others.map(({ id }) => ({ userId: id, score: 5 })),
      },
    },
  });
  const path = `/eser/${slug}`;
  const main = page.getByRole("main");
  const section = main.locator("#puanlar");

  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto(path);
  // İki puan ortalama için yetmez.
  await expect(section.getByText("2 puan. Ortalama, 3 puan")).toBeVisible();
  await section.getByRole("link", { name: "Puan vermek için giriş" }).click();
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(path);
  await expect(section.getByText("önce en az bir bölüm oku")).toBeVisible();

  const saved = page.waitForResponse("**/api/progress");
  await main.getByRole("link", { name: "Okumaya başla" }).click();
  await saved;
  await page.goto(path);

  // Yıldız seçmeden gönderilmez, odak yıldızlara gider.
  await section.getByRole("button", { name: "Puan ver" }).click();
  await expect(section.getByText("1 ile 5 arasında")).toBeVisible();
  await expect(section.getByRole("radio", { name: "1 yıldız" })).toBeFocused();
  // Klavyeyle de seçilir.
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("radio", { name: "2 yıldız" })).toBeChecked();
  await section.getByLabel(/İncelemen/).fill("Sonu çok güzel <b>bağlandı</b>.");
  await section.getByRole("button", { name: "Puan ver" }).click();
  await expect(page.getByText("Puanın kaydedildi")).toBeVisible();
  await expect(section.getByText("5 üzerinden 4,0")).toBeAttached();
  await expect(main.getByRole("link", { name: /4,0/ })).toBeVisible();

  await section.getByRole("button", { name: "Puanını değiştir" }).click();
  await section.locator("label", { hasText: "5 yıldız" }).click();
  await section.getByRole("button", { name: "Kaydet" }).click();
  await expect(section.getByText("5 üzerinden 5,0")).toBeAttached();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBe(0);

  // Yazar incelemeyi görür, puan veremez.
  const authorPage = await (await browser.newContext()).newPage();
  await authorPage.goto(`/giris?sonra=${path}`);
  await fillSignIn(authorPage, author.email);
  const seen = authorPage.getByRole("main").locator("#puanlar");
  await expect(seen.getByText("Sonu çok güzel <b>bağlandı</b>.")).toBeVisible();
  await expect(seen.getByRole("radio")).toHaveCount(0);

  await section.getByRole("button", { name: "Puanını sil" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Puanını sil" })
    .click();
  await expect(section.getByRole("button", { name: "Puan ver" })).toBeVisible();
  await expect(section.getByText("2 puan. Ortalama, 3 puan")).toBeVisible();
  await authorPage.reload();
  await expect(seen.getByText("2 puan. Ortalama, 3 puan")).toBeVisible();
  await expect(seen.getByText("Sonu çok güzel")).toHaveCount(0);
});
