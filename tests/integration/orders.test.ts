import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { SHIPPING } from "@/lib/shipping";
import { createAddress, listAddresses } from "@/server/addresses";
import { addToCart } from "@/server/cart";
import { placeOrder, releaseOrder } from "@/server/orders";
import { FakeIyzico } from "../fake-iyzico";
import { resetDatabase } from "./reset";

// Faz 7 Blok D: sipariş, stok ayırma, ödeme sonucu ve süre aşımı.

const FAKE_KEYS_ENV = vi.hoisted(() => ({
  IYZICO_API_KEY: "sahte-api",
  IYZICO_SECRET_KEY: "sahte-gizli",
}));
vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return {
    env: {
      ...actual.env,
      IYZICO_BASE_URL: "http://iyzico.test",
      ...FAKE_KEYS_ENV,
    },
  };
});
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { confirmPayment, expirePendingOrders, startPayment } =
  await import("@/server/payments");
const { POST: webhook } = await import("@/app/api/odeme/iyzico/bildirim/route");
const { webhookSignature } = await import("@/lib/payments/iyzico");

let fake: FakeIyzico;
let readerId: string;
let addressId: string;
let counter = 0;

afterAll(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  fake = new FakeIyzico("http://iyzico.test");
  vi.stubGlobal("fetch", fake.fetch);
  readerId = await user("okur");
  addressId = await address(readerId);
});

async function user(username: string) {
  const created = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username },
  });
  return created.id;
}

async function address(userId: string) {
  await createAddress(userId, {
    label: "Ev",
    fullName: "Ada Nur Yılmaz",
    phone: "05321234567",
    city: "İzmir",
    district: "Bornova",
    line: "Kazımdirik Mah. 1. Sok. No: 3",
    postalCode: undefined,
    isDefault: true,
  });
  return (await listAddresses(userId))[0]!.id;
}

async function variant(priceKurus = 20000, stock = 5) {
  const n = ++counter;
  const product = await db.product.create({
    data: {
      name: `Poster ${n}`,
      slug: `poster-${n}`,
      description: "Kuşe.",
      category: "POSTER",
      status: "PUBLISHED",
      publishedAt: new Date(),
      variants: {
        create: {
          sku: `PST-${n}`,
          name: "A3",
          priceKurus,
          stock,
          weightGrams: 200,
        },
      },
    },
    select: { variants: { select: { id: true } } },
  });
  return product.variants[0]!.id;
}

const stockOf = async (id: string) =>
  (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;

async function order(userId = readerId, address = addressId, coupon?: string) {
  const items = await db.cartItem.findMany({
    where: { cart: { userId } },
    select: { quantity: true, variant: { select: { priceKurus: true } } },
  });
  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * item.variant.priceKurus,
    0,
  );
  let discount = 0;
  if (coupon) {
    const found = await db.coupon.findUniqueOrThrow({
      where: { code: coupon },
    });
    discount =
      found.type === "FIXED"
        ? found.value
        : Math.floor((subtotal * found.value) / 100);
  }
  const payable = subtotal - discount;
  const shipping = payable >= SHIPPING.freeOverKurus ? 0 : SHIPPING.baseKurus;
  return placeOrder(userId, {
    addressId: address,
    coupon,
    expectedTotalKurus: payable + shipping,
  });
}

describe("sipariş verme", () => {
  it("tutarı yeniden hesaplar, stoğu ve kuponu ayırır", async () => {
    const a = await variant(20000, 5);
    await addToCart(readerId, a, 2);
    await db.coupon.create({
      data: { code: "ON", type: "PERCENT", value: 10 },
    });

    const placed = await order(readerId, addressId, "ON");
    expect(placed.error).toBeNull();
    expect(placed.order).toMatchObject({
      totalKurus: 36000 + SHIPPING.baseKurus,
      discountKurus: 4000,
    });
    expect(await stockOf(a)).toBe(3);
    expect(
      (await db.coupon.findUniqueOrThrow({ where: { code: "ON" } })).usedCount,
    ).toBe(1);
    const saved = await db.order.findUniqueOrThrow({
      where: { id: placed.order!.id },
      include: { items: true, events: true },
    });
    expect(saved).toMatchObject({
      status: "PENDING",
      couponCode: "ON",
      contactEmail: "okur@example.com",
      addressSnapshot: { city: "İzmir", phone: "05321234567" },
    });
    expect(saved.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(saved.items).toMatchObject([
      { sku: expect.any(String), quantity: 2 },
    ]);
    // Sepet ödeme alınana dek kalır.
    expect(await db.cartItem.count()).toBe(1);
  });

  it("ekrandaki tutar ya da stok değişmişse sipariş verilmez", async () => {
    const a = await variant(20000, 5);
    await addToCart(readerId, a, 2);
    expect(
      (await placeOrder(readerId, { addressId, expectedTotalKurus: 1 })).error
        ?.code,
    ).toBe("PRICE_CHANGED");
    await db.productVariant.update({ where: { id: a }, data: { stock: 1 } });
    expect((await order()).error?.code).toBe("CART_CHANGED");
    expect(await stockOf(a)).toBe(1);
    expect(await db.order.count()).toBe(0);
  });

  it("başkasının adresiyle sipariş verilmez", async () => {
    const otherId = await user("baska");
    const otherAddress = await address(otherId);
    await addToCart(readerId, await variant(), 1);
    expect((await order(readerId, otherAddress)).error?.status).toBe(404);
  });

  it("son ürünü aynı anda iki okur alamaz", async () => {
    const a = await variant(20000, 1);
    const otherId = await user("baska");
    const otherAddress = await address(otherId);
    await addToCart(readerId, a, 1);
    await addToCart(otherId, a, 1);
    const results = await Promise.all([order(), order(otherId, otherAddress)]);
    expect(results.filter((result) => result.order)).toHaveLength(1);
    expect(
      results.filter((result) => result.error?.code === "CART_CHANGED"),
    ).toHaveLength(1);
    expect(await stockOf(a)).toBe(0);
  });

  it("kupon kullanım sınırı dolunca ikinci sipariş reddedilir", async () => {
    await db.coupon.create({
      data: { code: "TEK", type: "FIXED", value: 1000, maxUses: 1 },
    });
    const a = await variant();
    const otherId = await user("baska");
    const otherAddress = await address(otherId);
    await addToCart(readerId, a, 1);
    await addToCart(otherId, a, 1);
    expect((await order(readerId, addressId, "TEK")).error).toBeNull();
    expect((await order(otherId, otherAddress, "TEK")).error?.code).toBe(
      "COUPON_INVALID",
    );
  });

  it("yeni sipariş, okurun ödenmemiş eski siparişini iptal eder", async () => {
    const a = await variant(20000, 2);
    await addToCart(readerId, a, 2);
    const first = await order();
    const second = await order();
    expect(second.error).toBeNull();
    expect(
      await db.order.findUniqueOrThrow({ where: { id: first.order!.id } }),
    ).toMatchObject({ status: "CANCELLED" });
    expect(await stockOf(a)).toBe(0);
  });

  it("iptal stoğu ve kuponu geri verir, bir kez", async () => {
    await db.coupon.create({
      data: { code: "ON", type: "FIXED", value: 1000 },
    });
    const a = await variant(20000, 5);
    await addToCart(readerId, a, 3);
    const placed = await order(readerId, addressId, "ON");
    expect(await releaseOrder(placed.order!.id, "Deneme")).toBe(true);
    expect(await releaseOrder(placed.order!.id, "Deneme")).toBe(false);
    expect(await stockOf(a)).toBe(5);
    expect(
      (await db.coupon.findUniqueOrThrow({ where: { code: "ON" } })).usedCount,
    ).toBe(0);
  });
});

describe("ödeme", () => {
  async function started() {
    const a = await variant(20000, 5);
    await addToCart(readerId, a, 1);
    const placed = (await order()).order!;
    const payment = await startPayment(placed, {
      userId: readerId,
      ip: "10.0.0.1",
    });
    const token = payment!.url.split("/").at(-1)!;
    return { a, orderId: placed.id, token };
  }

  it("başarılı ödeme siparişi öder ve sepeti boşaltır; tekrar gelen sonuç bir şey değiştirmez", async () => {
    const { orderId, token } = await started();
    fake.pay(token);
    expect(await confirmPayment(token)).toEqual({ orderId });
    expect(await confirmPayment(token)).toEqual({ orderId });
    const saved = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    expect(saved).toMatchObject({ status: "PAID", expiresAt: null });
    expect(saved.paymentRef).toBe(fake.sessions.get(token)!.paymentId);
    expect(saved.events.map((event) => event.to)).toEqual(["PENDING", "PAID"]);
    expect(await db.cartItem.count()).toBe(0);
  });

  it("başarısız ödeme siparişi iptal eder, stok döner, sepet kalır", async () => {
    const { a, orderId, token } = await started();
    fake.pay(token, "FAILURE");
    await confirmPayment(token);
    expect(
      await db.order.findUniqueOrThrow({ where: { id: orderId } }),
    ).toMatchObject({ status: "CANCELLED" });
    expect(await stockOf(a)).toBe(5);
    expect(await db.cartItem.count()).toBe(1);
  });

  it("bilinmeyen token ve imzasız yanıt siparişi değiştirmez", async () => {
    const { orderId, token } = await started();
    expect(await confirmPayment("yok-boyle")).toBeNull();
    fake.pay(token);
    const real = fake.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const response = await real(url, init);
      const body = await response.json();
      return Response.json({ ...body, signature: "0".repeat(64) });
    });
    await confirmPayment(token);
    vi.stubGlobal("fetch", fake.fetch);
    expect(
      await db.order.findUniqueOrThrow({ where: { id: orderId } }),
    ).toMatchObject({ status: "PENDING" });
  });

  it("başlatılamayan ödeme siparişi hemen iptal eder", async () => {
    const a = await variant(20000, 5);
    await addToCart(readerId, a, 1);
    const placed = (await order()).order!;
    fake.failNextInitialize = true;
    expect(
      await startPayment(placed, { userId: readerId, ip: "10.0.0.1" }),
    ).toBeNull();
    expect(await stockOf(a)).toBe(5);
  });

  it("süresi dolan sipariş iptal edilir; ödemesi kaçmışsa ödenir", async () => {
    const paid = await started();
    fake.pay(paid.token);
    // Okur ödedi ama dönüş gelmedi; ikinci okur hiç ödemedi.
    const otherId = await user("baska");
    const otherAddress = await address(otherId);
    const b = await variant(20000, 5);
    await addToCart(otherId, b, 2);
    const unpaid = (await order(otherId, otherAddress)).order!;
    await db.order.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await expirePendingOrders(new Date())).toBe(1);
    expect(
      await db.order.findUniqueOrThrow({ where: { id: paid.orderId } }),
    ).toMatchObject({ status: "PAID" });
    expect(
      await db.order.findUniqueOrThrow({ where: { id: unpaid.id } }),
    ).toMatchObject({ status: "CANCELLED" });
    expect(await stockOf(b)).toBe(5);
  });

  it("iptalden sonra gelen ödeme: stok varsa sipariş ödenir, yoksa iade kaydı", async () => {
    const first = await started();
    await releaseOrder(first.orderId, "Süre doldu");
    fake.pay(first.token);
    await confirmPayment(first.token);
    expect(
      await db.order.findUniqueOrThrow({ where: { id: first.orderId } }),
    ).toMatchObject({ status: "PAID" });
    expect(await stockOf(first.a)).toBe(4);

    const second = await started();
    await releaseOrder(second.orderId, "Süre doldu");
    await db.productVariant.update({
      where: { id: second.a },
      data: { stock: 0 },
    });
    fake.pay(second.token);
    await confirmPayment(second.token);
    const saved = await db.order.findUniqueOrThrow({
      where: { id: second.orderId },
      include: { events: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    expect(saved.status).toBe("CANCELLED");
    expect(saved.paymentRef).not.toBeNull();
    expect(saved.events[0]!.note).toContain("iade edilmeli");
  });

  it("bildirim imzasız gelirse reddedilir, imzalıysa sonuç iyzico'ya sorulur", async () => {
    const { orderId, token } = await started();
    fake.pay(token);
    const body = {
      iyziEventType: "CHECKOUT_FORM_AUTH",
      iyziPaymentId: 123,
      token,
      paymentConversationId: orderId,
      status: "SUCCESS",
      merchantId: 1,
    };
    const send = (signature: string) =>
      webhook(
        new Request("http://localhost/api/odeme/iyzico/bildirim", {
          method: "POST",
          headers: { "x-iyz-signature-v3": signature },
          body: JSON.stringify(body),
        }),
      );
    expect((await send("0".repeat(64))).status).toBe(401);
    expect(
      await db.order.findUniqueOrThrow({ where: { id: orderId } }),
    ).toMatchObject({ status: "PENDING" });
    expect((await send(webhookSignature("sahte-gizli", body))).status).toBe(
      200,
    );
    expect(
      await db.order.findUniqueOrThrow({ where: { id: orderId } }),
    ).toMatchObject({ status: "PAID" });
  });
});
