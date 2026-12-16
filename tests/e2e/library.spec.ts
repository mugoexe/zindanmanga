import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function createWork() {
  const author = await createUser({});
  const now = new Date();
  const slug = `liman-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Batık Liman",
      slug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: [1, 2, 3].map((number) => ({
          number,
          title: "",
          status: "PUBLISHED" as const,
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
        })),
      },
    },
  });
  return { id: work.id, path: `/eser/${slug}` };
}

test("misafirken okunan yer hesaba geçer, eser kütüphaneye eklenir ve çıkarılır", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  const work = await createWork();
  const user = await createUser({});

  // Misafir birinci bölümü bitirir.
  await page.goto(work.path);
  await page.getByRole("link", { name: "Okumaya başla" }).click();
  await expect(
    page.getByRole("progressbar", { name: "Okuma ilerlemesi" }),
  ).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("link", { name: "Batık Liman" }).click();
  await expect(
    page.getByRole("link", { name: "Devam et: Bölüm 2" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Kütüphaneye ekle" }).click();
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL(work.path);
  await expect(
    page.getByRole("link", { name: "Devam et: Bölüm 2" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kütüphaneye ekle" }).click();
  await expect(page.getByText("Kütüphanene eklendi")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Kütüphaneden çıkar" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("zindan-kalinan-yer")),
  ).toBeNull();

  await page.goto("/kutuphane");
  const main = page.getByRole("main");
  await expect(main.getByText("Bölüm 1, %100")).toBeVisible();
  await expect(main.getByText("2 bölüm seni bekliyor")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await main.getByRole("link", { name: "Kaydettiklerim" }).click();
  await expect(page).toHaveURL("/kutuphane?liste=kayitli");
  await expect(
    main.getByRole("link", { name: "Batık Liman: devam et" }),
  ).toBeVisible();

  // Yayından kalkan eser listede kalır, açılmaz, çıkarılabilir.
  await db.work.update({ where: { id: work.id }, data: { status: "DRAFT" } });
  await page.reload();
  await expect(main.getByText("Artık yayında değil")).toBeVisible();
  await expect(main.getByRole("link", { name: "Batık Liman" })).toHaveCount(0);
  await main
    .getByRole("button", { name: "Batık Liman: kütüphaneden çıkar" })
    .click();
  await expect(main.getByText("Kütüphanen boş.")).toBeVisible();
});

test("kütüphane girişe yönlendirir, başkasının listesi görünmez", async ({
  page,
}) => {
  const work = await createWork();
  const [owner, other] = [await createUser({}), await createUser({})];
  await db.libraryItem.create({ data: { userId: owner.id, workId: work.id } });
  await page.goto("/kutuphane?liste=kayitli");
  await expect(page).toHaveURL(/\/giris\?sonra=%2Fkutuphane/);
  await fillSignIn(page, other.email);
  await expect(page.getByText("Henüz okumaya başlamadın.")).toBeVisible();
  await page.goto("/kutuphane?liste=kayitli");
  await expect(page.getByText("Kütüphanen boş.")).toBeVisible();
  expect(await page.content()).not.toContain("Batık Liman");
});
