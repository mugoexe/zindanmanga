import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("arama ve filtreler adreste durur, paylaşılan adres aynı listeyi açar", async ({
  page,
  browser,
}) => {
  const author = await createUser({});
  const now = new Date();
  // Veritabanı öteki testlerle ortaktır, aramaya özgü bir kelime kullanılır.
  const word = `zk${randomUUID().replace(/\D/g, "").slice(0, 8)}`;
  const tag = await db.tag.create({ data: { slug: word, name: word } });
  const create = (
    title: string,
    stage: "ONGOING" | "COMPLETED",
    type: "NOVEL" | "WEBTOON" = "NOVEL",
  ) =>
    db.work.create({
      data: {
        authorId: author.id,
        title: `${title} ${word}`,
        slug: `${stage.toLowerCase()}-${word}`,
        synopsis: "",
        genreSlug: "fantastik",
        ageRating: "GENERAL",
        stage,
        type,
        originalConfirmedAt: now,
        status: "PUBLISHED",
        publishedAt: now,
        tags: { create: { tagId: tag.id, position: 0 } },
        chapters: {
          create: {
            number: 1,
            title: "",
            status: "PUBLISHED",
            publishedAt: now,
          },
        },
        listing: {
          create: {
            publishedAt: now,
            chapterCount: 1,
            searchTitle: `${title.toLowerCase()} ${word}`,
          },
        },
      },
    });
  await create("Deniz", "ONGOING");
  await create("Orman", "COMPLETED", "WEBTOON");

  const main = page.getByRole("main");
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/kesfet");
  await main.getByRole("searchbox").fill(word.toUpperCase());
  await main.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(`/kesfet?q=${word.toUpperCase()}`);
  await expect(main.getByText("2 eser", { exact: true })).toBeVisible();

  await main.getByLabel("Durum").selectOption("Tamamlandı");
  await main.getByRole("button", { name: "Uygula" }).click();
  await expect(main.getByText("1 eser", { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: `Orman ${word}` })).toBeVisible();
  await main.getByRole("link", { name: "Yeni", exact: true }).click();
  await expect(page).toHaveURL(/durum=COMPLETED.*sirala=yeni/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBe(0);

  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  const shared = other.getByRole("main");
  await expect(shared.getByText("1 eser", { exact: true })).toBeVisible();
  await expect(shared.getByLabel("Durum")).toHaveValue("COMPLETED");
  await expect(shared.getByRole("searchbox")).toHaveValue(word.toUpperCase());

  // Eser sayfasındaki etiket keşfete götürür.
  await main.getByRole("link", { name: `Orman ${word}` }).click();
  await main.getByRole("link", { name: word, exact: true }).click();
  await expect(page).toHaveURL(`/kesfet?etiket=${word}`);
  await expect(main.getByText("2 eser", { exact: true })).toBeVisible();
  // Biçim sekmesi öteki filtreleri korur, görsel eserin kartı biçimini yazar.
  const types = main.getByRole("navigation", { name: "Biçim" });
  await expect(types.getByRole("link")).toHaveText([
    "Hepsi",
    "Novel",
    "Webtoon",
    "Manhua",
    "Manga",
  ]);
  await types.getByRole("link", { name: "Webtoon" }).click();
  await expect(page).toHaveURL(`/kesfet?etiket=${word}&bicim=WEBTOON`);
  await expect(main.getByText("1 eser", { exact: true })).toBeVisible();
  await expect(types.getByRole("link", { name: "Webtoon" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(main.getByText("Webtoon, Fantastik, 1 bölüm")).toBeVisible();
  await types.getByRole("link", { name: "Hepsi" }).click();
  await expect(page).toHaveURL(`/kesfet?etiket=${word}`);
  await main.getByRole("link", { name: `${word} etiketini kaldır` }).click();
  await expect(page).toHaveURL("/kesfet");

  await page.goto(`/kesfet?q=${word}yok`);
  await expect(main.getByText("Buna uyan eser bulunamadı.")).toBeVisible();
});

test("yazar eserin durumunu değiştirir", async ({ page }) => {
  const author = await createUser({});
  const now = new Date();
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Biten Yol",
      slug: `biten-${randomUUID()}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
    },
  });
  await page.goto(`/giris?sonra=/studyo/${work.id}`);
  await fillSignIn(page, author.email);
  const main = page.getByRole("main");
  await main.getByLabel("Eserin durumu").selectOption("Tamamlandı");
  await main.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Kaydedildi")).toBeVisible();
  await page.goto(`/eser/${work.slug}`);
  await expect(main.getByText("tamamlandı")).toBeVisible();
});
