import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db, fillSignIn, openAsStaff } from "./helpers";

// Faz 7 Blok E: yönetim siparişi hazırlar ve kargoya verir, okur izler.

test.afterAll(async () => {
  await db.$disconnect();
});

async function paidOrder() {
  const unique = randomUUID().slice(0, 8);
  const reader = await createUser({});
  const order = await db.order.create({
    data: {
      userId: reader.id,
      status: "PAID",
      subtotalKurus: 49980,
      shippingKurus: 4990,
      totalKurus: 54970,
      addressSnapshot: {
        fullName: "Ada Yılmaz",
        phone: "05321234567",
        city: "İzmir",
        district: "Bornova",
        line: "Kazımdirik Mah. 1. Sok. No: 3",
        postalCode: null,
      },
      contactEmail: reader.email,
      paymentProvider: "iyzico",
      paymentRef: `odeme-${unique}`,
      paidAt: new Date(),
      items: {
        create: {
          productName: `Harita Posteri ${unique}`,
          variantName: "A2",
          sku: `HRT-${unique}`,
          unitPriceKurus: 24990,
          quantity: 2,
        },
      },
      events: { create: [{ to: "PENDING" }, { from: "PENDING", to: "PAID" }] },
    },
    select: { id: true, number: true },
  });
  return { reader, order, tracking: `YK${unique.toUpperCase()}` };
}

test("yönetim siparişi hazırlar ve kargoya verir; okur siparişlerinde takip numarasını görür", async ({
  browser,
  page,
}) => {
  test.setTimeout(90_000);
  const [{ reader, order, tracking }, manager] = await Promise.all([
    paidOrder(),
    createUser({ role: "SHOP_MANAGER" }),
  ]);

  const { page: m, main } = await openAsStaff(
    browser,
    manager.email,
    "/admin/siparisler?durum=odendi",
  );
  await main
    .getByRole("link", { name: `#${order.number}`, exact: true })
    .click();
  await expect(m).toHaveURL(`/admin/siparisler/${order.number}`);
  const detail = m.getByRole("main");
  await expect(
    detail.getByRole("heading", { name: `Sipariş #${order.number}` }),
  ).toBeVisible();
  await detail
    .getByRole("button", { name: "Hazırlanıyor olarak işaretle" })
    .click();
  await expect(m.getByText("Durum güncellendi")).toBeVisible();

  // Kargo firması seçilmeden gönderilemez.
  await detail.getByRole("button", { name: "Kargoya ver" }).click();
  await expect(detail.getByText("Kargo firmasını seç.").last()).toBeVisible();
  await detail.getByLabel("Kargo firması").selectOption("Yurtiçi Kargo");
  await detail.getByLabel("Takip numarası").fill(tracking.toLowerCase());
  await detail.getByRole("button", { name: "Kargoya ver" }).click();
  await expect(
    m.getByText("Kargoya verildi, alıcıya e-posta gitti"),
  ).toBeVisible();
  await expect(
    detail.getByText(`Yurtiçi Kargo, takip numarası ${tracking}`),
  ).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "Teslim edildi olarak işaretle" }),
  ).toBeVisible();

  // Okur.
  await page.goto("/hesap/siparisler");
  await fillSignIn(page, reader.email);
  await expect(page).toHaveURL("/hesap/siparisler");
  const item = page
    .getByRole("listitem")
    .filter({ hasText: `#${order.number}` });
  await expect(item.getByText("Kargoda")).toBeVisible();
  await item.getByRole("link", { name: `Sipariş #${order.number}` }).click();
  await expect(page).toHaveURL(`/hesap/siparisler/${order.number}`);
  const mine = page.getByRole("main");
  await expect(
    mine.getByText(`Yurtiçi Kargo, takip numarası ${tracking}`),
  ).toBeVisible();
  await expect(mine.getByText("Ada Yılmaz")).toBeVisible();
  await expect(mine.locator("dl").filter({ hasText: "Toplam" })).toContainText(
    "₺549,70",
  );
});

test("okur başkasının siparişini açamaz", async ({ page }) => {
  const [{ order }, stranger] = await Promise.all([
    paidOrder(),
    createUser({}),
  ]);
  await page.goto(`/hesap/siparisler/${order.number}`);
  await fillSignIn(page, stranger.email);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /bulunamadı/i,
  );
});
