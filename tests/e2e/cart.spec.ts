import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn } from "./helpers";

// Faz 7 Blok C: misafir sepeti, girişte birleşme, kupon ve adres defteri.

test.afterAll(async () => {
  await db.$disconnect();
});

async function createProduct(priceKurus: number, stock: number) {
  const unique = randomUUID().slice(0, 8);
  const product = await db.product.create({
    data: {
      name: `Fener Posteri ${unique}`,
      slug: `fener-posteri-${unique}`,
      description: "Kalın kuşe kâğıt.",
      category: "POSTER",
      status: "PUBLISHED",
      publishedAt: new Date(),
      variants: {
        create: {
          sku: `FNR-${unique.toUpperCase()}`,
          name: "A3",
          priceKurus,
          stock,
          weightGrams: 300,
        },
      },
    },
    select: { name: true, slug: true, variants: { select: { id: true } } },
  });
  return { ...product, variantId: product.variants[0]!.id };
}

test("misafir sepeti, kupon ve girişte hesaba taşınma", async ({ page }) => {
  const product = await createProduct(15000, 3);
  const code = `KIS${randomUUID().slice(0, 6).toUpperCase()}`;
  await db.coupon.create({ data: { code, type: "FIXED", value: 2000 } });
  const user = await createUser({});

  await page.goto(`/magaza/${product.slug}`);
  await page.getByRole("button", { name: "Sepete ekle" }).click();
  await expect(page.getByText("Sepete eklendi")).toBeVisible();

  await page.getByRole("link", { name: "Sepet", exact: true }).click();
  await expect(page).toHaveURL("/sepet");
  const summary = page.getByRole("region", { name: "Sipariş özeti" });
  await expect(summary.getByText("₺150,00").first()).toBeVisible();
  // 150 TL: eşiğin altında, kargo alınır.
  await expect(summary.getByText("₺49,90")).toBeVisible();

  // Stok 3: artır düğmesi üçte kapanır.
  const increase = page.getByRole("button", {
    name: `${product.name} (A3) adedini artır`,
  });
  await increase.click();
  await expect(page.getByLabel("Adet")).toHaveValue("2");
  await increase.click();
  await expect(page.getByLabel("Adet")).toHaveValue("3");
  await expect(increase).toBeDisabled();
  await expect(summary.getByText("₺450,00").first()).toBeVisible();

  await page.getByLabel("Kupon kodu").fill("YOK-BOYLE");
  await page.getByRole("button", { name: "Uygula" }).click();
  await expect(page.getByText("Bu kupon kodu bulunamadı.")).toBeVisible();
  await page.getByLabel("Kupon kodu").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Uygula" }).click();
  await expect(page.getByText(`${code} uygulandı.`)).toBeVisible();
  // 450 - 20 = 430 TL, kargo 49,90 TL.
  await expect(summary.getByText("₺479,90")).toBeVisible();

  // Fiyat değişir: sepet açılınca okura söylenir.
  await db.productVariant.update({
    where: { id: product.variantId },
    data: { priceKurus: 16000 },
  });
  await page.reload();
  await expect(
    page.getByText(`${product.name} (A3) fiyatı değişti`),
  ).toBeVisible();

  await page.getByRole("link", { name: "Ödeme için giriş yap" }).click();
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/sepet");
  await expect
    .poll(() =>
      db.cartItem.findFirst({
        where: { cart: { userId: user.id } },
        select: { quantity: true },
      }),
    )
    .toEqual({ quantity: 3 });
  await page.reload();
  await expect(page.getByLabel("Adet")).toHaveValue("3");
  await expect(
    page.getByRole("button", { name: "Ödemeye geç" }),
  ).toBeDisabled();

  await page
    .getByRole("button", {
      name: `${product.name} (A3) ürününü sepetten çıkar`,
    })
    .click();
  await expect(page.getByText("Sepetin boş.")).toBeVisible();
});

test("adres defteri: ekle, düzenle, varsayılan yap, sil", async ({ page }) => {
  const user = await createUser({});
  await page.goto("/hesap/adresler");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap/adresler");
  await expect(page.getByText("Henüz kayıtlı adresin yok.")).toBeVisible();

  const form = page.getByRole("form", { name: "Yeni adres" });
  await form.getByLabel("Adres adı").fill("Ev");
  await form.getByLabel("Ad soyad").fill("Ada Yılmaz");
  await form.getByLabel("Telefon").fill("12345");
  await form.getByLabel("İl", { exact: true }).fill("İzmir");
  await form.getByLabel("İlçe").fill("Bornova");
  await form.getByLabel("Açık adres").fill("Kazımdirik Mah. 1. Sok. No: 3");
  await form.getByRole("button", { name: "Adresi ekle" }).click();
  await expect(
    form.getByText("Geçerli bir Türkiye telefon numarası yaz"),
  ).toBeVisible();
  await form.getByLabel("Telefon").fill("0532 123 45 67");
  await form.getByRole("button", { name: "Adresi ekle" }).click();
  await expect(page.getByText("Adres eklendi")).toBeVisible();
  await expect(page.getByText("05321234567")).toBeVisible();
  await expect(page.getByText("Varsayılan", { exact: true })).toBeVisible();

  await form.getByLabel("Adres adı").fill("İş");
  await form.getByLabel("Ad soyad").fill("Ada Yılmaz");
  await form.getByLabel("Telefon").fill("0212 555 00 11");
  await form.getByLabel("İl", { exact: true }).fill("İstanbul");
  await form.getByLabel("İlçe").fill("Kadıköy");
  await form.getByLabel("Açık adres").fill("Moda Cad. No: 5");
  await form.getByRole("button", { name: "Adresi ekle" }).click();
  await expect(page.getByText("Moda Cad. No: 5")).toBeVisible();

  await page.getByRole("button", { name: "Varsayılan yap" }).click();
  await expect(page.getByText("Varsayılan adres değişti")).toBeVisible();
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.getByText("Varsayılan", { exact: true }) }),
  ).toContainText("Moda Cad.");

  await page.getByRole("button", { name: "Düzenle" }).first().click();
  const edit = page.getByRole("form", { name: "Düzenle: İş" });
  await edit.getByLabel("Açık adres").fill("Moda Cad. No: 7");
  await edit.getByRole("button", { name: "Adresi kaydet" }).click();
  await expect(page.getByText("Moda Cad. No: 7")).toBeVisible();

  await page.getByRole("button", { name: "Sil" }).last().click();
  await page.getByRole("dialog").getByRole("button", { name: "Sil" }).click();
  await expect(page.getByText("Adres silindi")).toBeVisible();
  await expect(page.getByText("Kazımdirik Mah.")).toHaveCount(0);
  expect(await db.address.count({ where: { userId: user.id } })).toBe(1);
});
