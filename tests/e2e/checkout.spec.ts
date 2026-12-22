import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { expect, test } from "@playwright/test";
import { IYZICO_PORT } from "../../playwright.config";
import { FakeIyzico } from "../fake-iyzico";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

const TERMS_REQUIRED =
  "Devam etmek için ön bilgilendirme formunu ve mesafeli satış sözleşmesini onayla.";

// Faz 7 Blok D: sepetten ödemeye, sahte iyzico'nun barındırılan sayfasıyla.

const iyzico = new FakeIyzico(`http://localhost:${IYZICO_PORT}`);
let server: Server;

test.beforeAll(async () => {
  server = await iyzico.listen(IYZICO_PORT);
});

test.afterAll(async () => {
  server.close();
  await db.$disconnect();
});

async function readyReader(stock: number) {
  const unique = randomUUID().slice(0, 8);
  const product = await db.product.create({
    data: {
      name: `Harita Posteri ${unique}`,
      slug: `harita-posteri-${unique}`,
      description: "Kuşe.",
      category: "POSTER",
      status: "PUBLISHED",
      publishedAt: new Date(),
      variants: {
        create: {
          sku: `HRT-${unique.toUpperCase()}`,
          name: "A2",
          priceKurus: 24990,
          stock,
          weightGrams: 400,
        },
      },
    },
    select: { slug: true, variants: { select: { id: true } } },
  });
  const user = await createUser({});
  await db.address.create({
    data: {
      userId: user.id,
      label: "Ev",
      fullName: "Ada Yılmaz",
      phone: "05321234567",
      city: "İzmir",
      district: "Bornova",
      line: "Kazımdirik Mah. 1. Sok. No: 3",
      isDefault: true,
    },
  });
  await db.cart.create({
    data: {
      userId: user.id,
      items: {
        create: {
          variantId: product.variants[0]!.id,
          quantity: 2,
          seenPriceKurus: 24990,
        },
      },
    },
  });
  return { user, variantId: product.variants[0]!.id };
}

const stockOf = async (id: string) =>
  (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;

test("ödeme: sipariş, iyzico sayfası, dönüş ve ödenmiş sipariş", async ({
  page,
}) => {
  const { user, variantId } = await readyReader(5);
  await page.goto("/odeme");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/odeme");
  await page.goto("/sepet");
  await page.getByRole("link", { name: "Ödemeye geç" }).click();
  await expect(page).toHaveURL("/odeme");

  await expect(page.getByRole("radio", { name: /Ev/ })).toBeChecked();
  // 2 × 249,90 = 499,80 TL: eşiğin altında, kargo 49,90 TL.
  await expect(
    page
      .getByRole("region", { name: "Sipariş", exact: true })
      .getByText("₺549,70"),
  ).toBeVisible();
  // Sözleşme onaylanmadan sipariş verilmez.
  await page.getByRole("button", { name: "Siparişi ver ve öde" }).click();
  await expect(page.getByText(TERMS_REQUIRED)).toBeVisible();
  expect(await stockOf(variantId)).toBe(5);
  await page.getByRole("checkbox", { name: /Ön bilgilendirme formu/ }).check();
  await page.getByRole("button", { name: "Siparişi ver ve öde" }).click();

  await expect(page).toHaveURL(/localhost:3127\/odeme-sayfasi\//);
  await expect(page.getByText("Tutar: 549.7 TL")).toBeVisible();
  // Ödeme sayfası açıkken stok siparişe ayrılmıştır.
  expect(await stockOf(variantId)).toBe(3);
  await page.getByRole("button", { name: "Öde" }).click();

  await expect(page).toHaveURL(/\/odeme\/sonuc\?siparis=/);
  await expect(
    page.getByRole("heading", { name: /Ödemen alındı. Sipariş numaran: #\d+/ }),
  ).toBeVisible();
  const order = await db.order.findFirstOrThrow({ where: { userId: user.id } });
  expect(order).toMatchObject({
    status: "PAID",
    totalKurus: 54970,
    paymentProvider: "iyzico",
  });
  expect(await stockOf(variantId)).toBe(3);
  await page.goto("/sepet");
  await expect(page.getByText("Sepetin boş.")).toBeVisible();
});

test("ödemeden vazgeçince sipariş iptal, stok geri, sepet yerinde", async ({
  page,
}) => {
  const { user, variantId } = await readyReader(2);
  await page.goto("/odeme");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/odeme");
  await page.getByRole("checkbox", { name: /Ön bilgilendirme formu/ }).check();
  await page.getByRole("button", { name: "Siparişi ver ve öde" }).click();
  await expect(page).toHaveURL(/odeme-sayfasi/);
  expect(await stockOf(variantId)).toBe(0);
  await page.getByRole("button", { name: "Vazgeç" }).click();

  await expect(
    page.getByRole("heading", { name: "Ödeme tamamlanmadı." }),
  ).toBeVisible();
  expect(await stockOf(variantId)).toBe(2);
  await page.getByRole("link", { name: "Sepete dön" }).click();
  await expect(page.getByLabel("Adet")).toHaveValue("2");
});

test("tutar değiştiyse sipariş verilmez", async ({ page }) => {
  const { user, variantId } = await readyReader(5);
  await page.goto("/odeme");
  await fillSignIn(page, user.email);
  await expect(
    page
      .getByRole("region", { name: "Sipariş", exact: true })
      .getByText("₺549,70"),
  ).toBeVisible();
  await db.productVariant.update({
    where: { id: variantId },
    data: { priceKurus: 26990 },
  });
  await page.getByRole("checkbox", { name: /Ön bilgilendirme formu/ }).check();
  await page.getByRole("button", { name: "Siparişi ver ve öde" }).click();
  await expect(page.getByText("Tutar değişti.")).toBeVisible();
  expect(await db.order.count({ where: { userId: user.id } })).toBe(0);
});

test("okur iade talebi açar, yönetim onaylar; para sahte iyzico'dan geri döner", async ({
  page,
  browser,
}) => {
  const { user, variantId } = await readyReader(5);
  await page.goto("/odeme");
  await fillSignIn(page, user.email);
  await page.getByRole("checkbox", { name: /Ön bilgilendirme formu/ }).check();
  await page.getByRole("button", { name: "Siparişi ver ve öde" }).click();
  await page.getByRole("button", { name: "Öde" }).click();
  await expect(page).toHaveURL(/\/odeme\/sonuc\?siparis=/);
  const order = await db.order.findFirstOrThrow({ where: { userId: user.id } });
  expect(order.termsVersion).not.toBeNull();

  await page.goto(`/hesap/siparisler/${order.number}`);
  const main = page.getByRole("main");
  await main.getByLabel("Neden").selectOption("CHANGED_MIND");
  await main.getByRole("button", { name: "Talebi gönder" }).click();
  await expect(main.getByText(/İade talebin inceleniyor/)).toBeVisible();

  const staff = await createUser({ role: "SHOP_MANAGER" });
  const admin = await openAsStaff(
    browser,
    staff.email,
    `/admin/siparisler/${order.number}`,
  );
  await admin.main
    .getByRole("button", { name: "Onayla ve parayı iade et" })
    .click();
  await admin.page
    .getByRole("dialog")
    .getByRole("button", { name: "Onayla ve parayı iade et" })
    .click();
  await expect(
    admin.page.getByText("Ödeme iade edildi, alıcıya e-posta gitti"),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
    )
    .toBe("REFUNDED");
  // Kargoya çıkmamıştı: stok geri döner.
  expect(await stockOf(variantId)).toBe(5);

  await page.reload();
  await expect(
    main.getByText("İade talebin onaylandı, ödeme iade edildi."),
  ).toBeVisible();
  await admin.page.context().close();
});

// Faz 8 Blok A: jeton paketi aynı sahte iyzico ile alınır.
test("okur jeton alır: onay olmadan ödeme açılmaz, ödeme sonrası bakiye ve hareket görünür", async ({
  page,
}) => {
  const user = await createUser({});
  await db.address.create({
    data: {
      userId: user.id,
      label: "Ev",
      fullName: "Ada Yılmaz",
      phone: "05321234567",
      city: "İzmir",
      district: "Bornova",
      line: "Kazımdirik Mah. 1. Sok. No: 3",
      isDefault: true,
    },
  });
  await page.goto("/giris?sonra=/hesap/cuzdan");
  await fillSignIn(page, user.email);
  await expect(page).toHaveURL("/hesap/cuzdan");
  const main = page.getByRole("main");
  const balance = main.getByRole("definition");
  await expect(balance).toHaveText("0 jeton");

  const buy = main.getByRole("button", { name: "100 jeton: Satın al" });
  await buy.click();
  await expect(
    main.getByText("Devam etmek için cayma hakkı istisnasını onayla."),
  ).toBeVisible();
  expect(await db.tokenPurchase.count({ where: { userId: user.id } })).toBe(0);

  await main
    .getByRole("checkbox", { name: /cayma hakkımın bulunmadığını/ })
    .check();
  await buy.click();
  await expect(page).toHaveURL(/odeme-sayfasi\//);
  await expect(page.getByText("Tutar: 29.9 TL")).toBeVisible();
  await page.getByRole("button", { name: "Öde" }).click();

  await expect(page).toHaveURL(/\/hesap\/cuzdan\?yukleme=/);
  await expect(
    main.getByText("Ödemen alındı, 100 jeton cüzdanına yüklendi."),
  ).toBeVisible();
  await expect(balance).toHaveText("100 jeton");
  await expect(main.getByText("Jeton alımı")).toBeVisible();
  await expect(main.getByText("₺29,90 ödendi")).toBeVisible();
});
