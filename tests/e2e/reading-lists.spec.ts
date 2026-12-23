import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

async function createWork() {
  const author = await createUser({});
  const now = new Date();
  const slug = `pusula-${randomUUID()}`;
  await db.work.create({
    data: {
      authorId: author.id,
      title: "Kayıp Pusula",
      slug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
      },
    },
  });
  return `/eser/${slug}`;
}

test("liste oluşturulur, esere eklenir, açılınca profilde görünür", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const workPath = await createWork();
  const user = await createUser({});

  await page.goto("/giris?sonra=/hesap/listeler");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap/listeler");
  const main = page.getByRole("main");

  // Gizli liste.
  await main.getByLabel("Liste adı").fill("Yolculuk hikâyeleri");
  await main.getByRole("button", { name: "Liste oluştur" }).click();
  await expect(
    main.getByRole("link", { name: "Yolculuk hikâyeleri" }),
  ).toBeVisible();
  await expect(main.getByText("Yalnızca sen")).toBeVisible();

  // Eser sayfasından listeye ekle.
  await page.goto(workPath);
  await main.getByRole("button", { name: "Listeye ekle" }).click();
  await page.getByRole("checkbox", { name: "Yolculuk hikâyeleri" }).check();
  await expect(
    page.getByText("“Yolculuk hikâyeleri” listesine eklendi"),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Yolculuk hikâyeleri" }),
  ).toBeChecked();
  await page.keyboard.press("Escape");

  const list = await db.readingList.findFirstOrThrow({
    where: { ownerId: user.id },
  });
  const listPath = `/liste/${list.id}`;

  // Gizliyken başkası göremez.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(listPath);
  await expect(guest.getByRole("heading", { level: 1 })).not.toHaveText(
    "Yolculuk hikâyeleri",
  );

  // Herkese açık yap.
  await page.goto("/hesap/listeler");
  const edit = main.locator("details");
  await edit.getByText("Düzenle").click();
  await edit.getByLabel(/Herkese açık/).check();
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(main.getByText("Herkese açık", { exact: true })).toBeVisible();

  await guest.goto(listPath);
  await expect(
    guest.getByRole("heading", { level: 1, name: "Yolculuk hikâyeleri" }),
  ).toBeVisible();
  await expect(guest.getByRole("link", { name: /Kayıp Pusula/ })).toBeVisible();

  await guest.goto(`/yazar/${user.username}`);
  await expect(
    guest.getByRole("link", { name: /Yolculuk hikâyeleri/ }),
  ).toBeVisible();
  // Etkinlik özeti kendisi açmadıkça görünmez.
  await expect(guest.getByText("Okuma etkinliği")).toHaveCount(0);

  await page.goto("/hesap");
  await main.getByLabel("Etkinlik özetim profilimde görünsün").check();
  await expect(page.getByText("Ayar kaydedildi")).toBeVisible();
  await guest.goto(`/yazar/${user.username}`);
  await expect(
    guest.getByRole("heading", { name: "Okuma etkinliği" }),
  ).toBeVisible();

  // Sahibi eseri listeden çıkarır.
  await page.goto(listPath);
  await main
    .getByRole("button", { name: "Kayıp Pusula: listeden çıkar" })
    .click();
  await expect(main.getByText("Bu listede henüz eser yok.")).toBeVisible();
});
