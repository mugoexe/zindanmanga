import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { normalizeTerm } from "../../src/lib/content-filter";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("yönetici yasaklı ifade ekler, yorumda boşluklu yazılışı da engellenir", async ({
  browser,
  page,
}) => {
  test.setTimeout(60_000);
  // Liste bütün testler için ortaktır: başka hiçbir metinde geçmeyecek bir ifade.
  const word = `kotu${randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 6)}`;
  // Liste sadeleştirilmiş hâli gösterir (yinelenen harfler teke iner).
  const shown = normalizeTerm(word);
  const [admin, author, reader] = await Promise.all([
    createUser({ role: "ADMIN" }),
    createUser({}),
    createUser({}),
  ]);
  await db.user.update({
    where: { id: reader.id },
    data: { createdAt: new Date(Date.now() - 10 * 86_400_000) },
  });
  const now = new Date();
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Rüzgâr Gülü",
      slug: `ruzgar-${randomUUID()}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
    },
  });

  const { main: adminMain, page: adminPage } = await openAsStaff(
    browser,
    admin.email,
    "/admin/icerik",
  );
  await adminMain.getByLabel("İfade").fill(word.toUpperCase());
  await adminMain.getByRole("button", { name: "Listeye ekle" }).click();
  await expect(adminPage.getByText("Eklendi", { exact: true })).toBeVisible();
  await expect(adminMain.getByText(shown, { exact: true })).toBeVisible();

  const path = `/eser/${work.slug}`;
  await page.goto(`/giris?sonra=${path}`);
  await fillSignIn(page, reader.email);
  const main = page.getByRole("main");
  await main.getByLabel("Yorumun").fill(`Sen tam bir ${[...word].join(" ")}!`);
  await main.getByRole("button", { name: "Yorum yap" }).click();
  await expect(main.getByRole("alert")).toContainText(
    "içerik kurallarımıza uymayan",
  );
  await main.getByLabel("Yorumun").fill("Çok güzel başlamış.");
  await main.getByRole("button", { name: "Yorum yap" }).click();
  await expect(page.getByText("Yorumun yayımlandı")).toBeVisible();

  // Kurallar her sayfanın altından açılır.
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "İçerik kuralları" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "İçerik kuralları",
  );
  await expect(page.getByText(/Reşit olmayan birini içeren/)).toBeVisible();

  await adminMain.getByRole("button", { name: `${shown}: kaldır` }).click();
  await expect(
    adminPage.getByText("Kaldırıldı", { exact: true }),
  ).toBeVisible();
});
