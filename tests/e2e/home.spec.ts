import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("ana sayfa Türkçe olarak açılır", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect(page).toHaveTitle("Zindan");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

async function createWork() {
  const author = await createUser({});
  const now = new Date();
  const title = `Saat Kulesi ${randomUUID().slice(0, 8)}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title,
      slug: `saat-${randomUUID()}`,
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
        },
      },
      listing: {
        create: { publishedAt: now, chapterCount: 1, ratingAverage: 4.5 },
      },
    },
    include: { chapters: true },
  });
  return { ...work, chapterId: work.chapters[0]?.id ?? "" };
}

test("editörün seçtiği eser ana sayfada görünür ve çıkarılınca kaybolur", async ({
  browser,
}) => {
  // Dolu raf: ekranın dışında kalan kartlar sayfayı genişletmemeli.
  for (let i = 0; i < 5; i++) {
    const { id } = await createWork();
    await db.editorPick.create({ data: { workId: id } });
  }
  const work = await createWork();
  const editor = await createUser({ role: "EDITOR" });
  const reader = await createUser({});
  const path = `/eser/${work.slug}`;
  const guest = await (await browser.newContext()).newPage();
  const picks = guest.getByRole("region", { name: "Editörün seçtikleri" });
  const picked = picks.getByRole("link", { name: work.title });

  const { page: editorPage } = await openAsStaff(browser, editor.email, path);
  await editorPage
    .getByRole("button", { name: "Editör seçimine ekle" })
    .click();
  const remove = editorPage.getByRole("button", {
    name: "Editör seçiminden çıkar",
  });
  await expect(remove).toBeVisible();
  await guest.setViewportSize({ width: 375, height: 740 });
  await guest.goto("/");
  await expect(picked).toBeVisible();
  // Raflar kendi içinde kayar, sayfa yana taşmaz.
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBe(0);

  await remove.click();
  await expect(
    editorPage.getByRole("button", { name: "Editör seçimine ekle" }),
  ).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(picked).toHaveCount(0);

  // Sıradan okur düğmeyi görmez.
  await guest.goto(`/giris?sonra=${path}`);
  await fillSignIn(guest, reader.email);
  await expect(guest.getByRole("button", { name: "Takip et" })).toBeVisible();
  await expect(guest.getByRole("button", { name: /Editör seçim/ })).toHaveCount(
    0,
  );
});

test("yarım kalan eser ana sayfanın başında durur", async ({ page }) => {
  const work = await createWork();
  const reader = await createUser({});
  await db.readingProgress.create({
    data: {
      userId: reader.id,
      workId: work.id,
      chapterId: work.chapterId,
      position: 400,
    },
  });
  await page.goto("/giris");
  await fillSignIn(page, reader.email);
  await expect(page).toHaveURL("/");
  const shelf = page.getByRole("region", { name: "Devam et" });
  await expect(shelf.getByText("Bölüm 1, %40")).toBeVisible();
  await expect(page.getByText("Kapının ardında hikâyeler var.")).toHaveCount(0);
  await shelf.getByRole("link", { name: `${work.title}: devam et` }).click();
  await expect(page).toHaveURL(`/oku/${work.slug}/${work.chapterId}`);
});
