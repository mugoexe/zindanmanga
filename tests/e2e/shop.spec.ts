import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { createBucket, createUser, db, openAsStaff } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

test("mağaza yöneticisi esere bağlı ürünü yazar onayıyla yayımlar; okur mağazada ve eser sayfasında görür", async ({
  browser,
  page,
}) => {
  test.setTimeout(90_000);
  await createBucket();
  const [manager, author] = await Promise.all([
    createUser({ role: "SHOP_MANAGER" }),
    createUser({}),
  ]);
  const workSlug = `kara-kule-${randomUUID().slice(0, 8)}`;
  const now = new Date();
  await db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug: workSlug,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Kapı",
          status: "PUBLISHED",
          publishedAt: now,
        },
      },
    },
  });
  const name = `Kule Posteri ${randomUUID().slice(0, 6)}`;

  const { page: m, main } = await openAsStaff(
    browser,
    manager.email,
    "/admin/magaza",
  );
  const form = main.locator("form").last();
  await form.getByLabel("Ürün adı").fill(name);
  await form.getByLabel("Açıklama").fill("Kalın kuşe kâğıt, A3.");
  await form.getByLabel("Kategori").selectOption("Poster");
  // Eser adresi yapıştırılabilir.
  await form
    .getByLabel("Eser (isteğe bağlı)")
    .fill(`https://zindan.example/eser/${workSlug}`);
  await form.getByRole("button", { name: "Ürünü oluştur" }).click();
  await expect(m).toHaveURL(/\/admin\/magaza\/[0-9a-f-]{36}$/);

  // Seçeneksiz ürün yayımlanamaz.
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(
    m.getByText("Yayımlamak için satışta en az bir seçenek gerekir."),
  ).toBeVisible();

  const variant = main.getByRole("form", { name: "Seçenek ekle" });
  await variant.getByLabel("Stok kodu").fill(`kk-${randomUUID().slice(0, 6)}`);
  await variant.getByLabel("Seçenek adı").fill("A3");
  await variant.getByLabel("Fiyat (TL)").fill("12.5");
  await variant.getByRole("button", { name: "Seçenek ekle" }).click();
  await expect(variant.getByText("Fiyatı 129,90 biçiminde yaz")).toBeVisible();
  await variant.getByLabel("Fiyat (TL)").fill("129,90");
  await variant.getByLabel("Stok", { exact: true }).fill("3");
  await variant.getByRole("button", { name: "Seçenek ekle" }).click();
  await expect(m.getByText("Seçenek eklendi")).toBeVisible();

  // Kırmızı çizgi: yazarın onayı kaydedilmeden yayın yok.
  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(
    m.getByText("Esere bağlı ürün, yazarın onayı kaydedilmeden yayımlanamaz."),
  ).toBeVisible();
  await main
    .getByLabel("Onay belgesi")
    .fill("Yazarın 23 Aralık 2026 tarihli e-postası");
  await main.getByRole("button", { name: "Onayı kaydet" }).click();
  await expect(m.getByText("Onay kaydedildi")).toBeVisible();
  await expect(main.getByText(/Deniz onayladı/)).toBeVisible();

  const image = await sharp({
    create: { width: 300, height: 200, channels: 3, background: "#aa3355" },
  })
    .png()
    .toBuffer();
  await main.locator('input[type="file"]').setInputFiles({
    name: "poster.png",
    mimeType: "image/png",
    buffer: image,
  });
  await expect(m.getByText("Görsel eklendi")).toBeVisible();
  await expect(
    main.getByRole("button", { name: "1. görseli kaldır" }),
  ).toBeVisible();

  await main.getByRole("button", { name: "Yayımla" }).click();
  await expect(m.getByText("Durum güncellendi")).toBeVisible();
  await expect(main.getByRole("button", { name: "Taslağa al" })).toBeVisible();

  // Okur.
  await page.goto("/magaza?kategori=poster");
  const card = page.getByRole("listitem").filter({ hasText: name });
  await expect(card.getByText("₺129,90")).toBeVisible();
  await expect(card.getByText("Poster · Yazar onaylı")).toBeVisible();
  await card.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Son 3 ürün")).toBeVisible();
  const gallery = page.getByRole("region", { name: "Ürün görselleri" });
  // Görsel ilk istekte dönüştürülür; makine yüklüyken 5 saniyeyi aşabilir.
  await expect(gallery.locator("img")).toHaveJSProperty("complete", true, {
    timeout: 15_000,
  });
  await page.getByRole("link", { name: "Kara Kule eserinden" }).click();
  await expect(page).toHaveURL(`/eser/${workSlug}`);
  const products = page.getByRole("region", { name: "Bu eserin ürünleri" });
  await expect(products.getByRole("link", { name })).toBeVisible();

  // Taslağa alınan ürün okurdan kalkar.
  await main.getByRole("button", { name: "Taslağa al" }).click();
  // Yayımlamanın bildirimi hâlâ ekranda olabilir: düğmenin dönmesi beklenir.
  await expect(main.getByRole("button", { name: "Yayımla" })).toBeVisible();
  await page.goto("/magaza?kategori=poster");
  await expect(page.getByText(name)).toHaveCount(0);
});

test("okur mağaza yönetimine giremez", async ({ page }) => {
  await page.goto("/admin/magaza");
  await expect(page).toHaveURL(/\/giris/);
});
