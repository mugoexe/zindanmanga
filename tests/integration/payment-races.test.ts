import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { SHIPPING } from "@/lib/shipping";
import { createAddress, listAddresses } from "@/server/addresses";
import { addToCart } from "@/server/cart";
import { placeOrder } from "@/server/orders";
import { FakeIyzico } from "../fake-iyzico";
import { resetDatabase } from "./reset";

// Faz 7 Blok G: çifte ödeme, bildirim tekrarı, stok yarışı, yanlış tutar
// ve kart verisinin sunucuya hiç gelmemesi.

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
const { refundOrder } = await import("@/server/refunds");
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

async function started(userId = readerId, address = addressId, stock = 5) {
  const a = await variant(20000, stock);
  await addToCart(userId, a, 1);
  const placed = (await order(userId, address)).order!;
  const payment = await startPayment(placed, { userId, ip: "10.0.0.1" });
  const token = payment!.url.split("/").at(-1)!;
  return { a, orderId: placed.id, token };
}

const saved = (id: string) =>
  db.order.findUniqueOrThrow({
    where: { id },
    include: { events: { orderBy: { createdAt: "asc" } } },
  });

function signedWebhook(token: string, orderId: string) {
  const body = {
    iyziEventType: "CHECKOUT_FORM_AUTH",
    iyziPaymentId: 123,
    token,
    paymentConversationId: orderId,
    status: "SUCCESS",
    merchantId: 1,
  };
  return () =>
    webhook(
      new Request("http://localhost/api/odeme/iyzico/bildirim", {
        method: "POST",
        headers: {
          "x-iyz-signature-v3": webhookSignature("sahte-gizli", body),
        },
        body: JSON.stringify(body),
      }),
    );
}

describe("tekrar ve yarış", () => {
  it("dönüş, bildirim ve tekrarları aynı anda gelse de sipariş bir kez ödenir", async () => {
    const { a, orderId, token } = await started();
    fake.pay(token);
    const send = signedWebhook(token, orderId);
    const results = await Promise.all([
      confirmPayment(token),
      confirmPayment(token),
      send(),
      send(),
      confirmPayment(token),
    ]);
    expect(
      results.filter((r) => r instanceof Response).map((r) => r.status),
    ).toEqual([200, 200]);
    const order = await saved(orderId);
    expect(order.status).toBe("PAID");
    expect(order.events.map((event) => event.to)).toEqual(["PENDING", "PAID"]);
    expect(await stockOf(a)).toBe(4);
    expect(await db.cartItem.count()).toBe(0);
    // Saatler sonra gelen tekrar da bir şey değiştirmez.
    expect((await send()).status).toBe(200);
    expect((await saved(orderId)).events).toHaveLength(2);
  });

  it("çifte ödeme: iptal edilen eski sipariş de ödenirse ikisi de ödenmiş olur, stok iki kez düşer", async () => {
    const first = await started();
    // Okur ödeme sayfasını kapatmadan yeni sipariş verir: eskisi iptal.
    await addToCart(readerId, first.a, 1);
    const second = (await order()).order!;
    expect((await saved(first.orderId)).status).toBe("CANCELLED");
    const payment = await startPayment(second, {
      userId: readerId,
      ip: "10.0.0.1",
    });
    const secondToken = payment!.url.split("/").at(-1)!;
    fake.pay(first.token);
    fake.pay(secondToken);
    await Promise.all([
      confirmPayment(first.token),
      confirmPayment(secondToken),
    ]);
    expect((await saved(first.orderId)).status).toBe("PAID");
    expect((await saved(second.id)).status).toBe("PAID");
    // Ödenmeyen sipariş sepeti boşaltmaz: ikinci siparişte 2 adet var.
    expect(await stockOf(first.a)).toBe(5 - 2 - 1);
  });

  it("çifte ödemede stok yetmezse geç gelen sipariş iptal kalır ve iade notu düşülür", async () => {
    const first = await started(readerId, addressId, 1);
    await addToCart(readerId, first.a, 1);
    const second = (await order()).order!;
    const payment = await startPayment(second, {
      userId: readerId,
      ip: "10.0.0.1",
    });
    const secondToken = payment!.url.split("/").at(-1)!;
    fake.pay(secondToken);
    fake.pay(first.token);
    await confirmPayment(secondToken);
    await confirmPayment(first.token);
    expect((await saved(second.id)).status).toBe("PAID");
    const late = await saved(first.orderId);
    expect(late.status).toBe("CANCELLED");
    expect(late.events.at(-1)!.note).toContain("iade edilmeli");
    expect(await stockOf(first.a)).toBe(0);
  });

  it("son ürünün ödemesi iki okurda aynı anda dönerse stok eksiye düşmez", async () => {
    const otherId = await user("diger");
    const otherAddress = await address(otherId);
    const a = await variant(20000, 1);
    await addToCart(readerId, a, 1);
    await addToCart(otherId, a, 1);
    const placed = await Promise.all([
      order(readerId, addressId),
      order(otherId, otherAddress),
    ]);
    // Stok ayrılırken yalnızca biri sipariş verebilir.
    expect(placed.filter((p) => p.order)).toHaveLength(1);
    expect(placed.find((p) => !p.order)!.error).toMatchObject({
      code: "CART_CHANGED",
    });
    expect(await stockOf(a)).toBe(0);
  });

  it("iptal ile geç gelen ödeme yarışırsa ürün iki kez satılmaz", async () => {
    const first = await started(readerId, addressId, 1);
    fake.pay(first.token);
    // Süre doldu işi ile ödeme dönüşü aynı anda.
    await Promise.all([
      expirePendingOrders(new Date(Date.now() + 60 * 60_000)),
      confirmPayment(first.token),
    ]);
    const order = await saved(first.orderId);
    expect(order.status).toBe("PAID");
    expect(await stockOf(first.a)).toBe(0);
  });
});

describe("yanlış tutar", () => {
  it("eksik ödenen sipariş ödenmiş sayılmaz; ödeme siparişe bir kez not edilir, kendiliğinden iade edilmez", async () => {
    const { orderId, token } = await started();
    fake.pay(token);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    fake.tampered.set(token, { paidKurus: order.totalKurus - 100 });
    await confirmPayment(token);
    await confirmPayment(token);
    let after = await saved(orderId);
    expect(after.status).toBe("PENDING");
    expect(after.paymentRef).toBe(fake.sessions.get(token)!.paymentId);
    expect(after.paymentItems).toBeNull();
    const notes = after.events.filter((event) =>
      event.note?.includes("uyuşmuyor"),
    );
    expect(notes).toHaveLength(1);
    // Süresi dolunca iptal edilir, kayıt durur; iade elle yapılır.
    await expirePendingOrders(new Date(Date.now() + 60 * 60_000));
    after = await saved(orderId);
    expect(after.status).toBe("CANCELLED");
    const staff = await user("magazaci");
    expect((await refundOrder(staff, orderId, "10.0.0.2")).error).toMatchObject(
      { code: "REFUND_MANUAL" },
    );
    expect(fake.refunds).toHaveLength(0);
  });

  it("fazla ödeme de, başka sepetin ödemesi de, başka para birimi de kabul edilmez", async () => {
    for (const tamper of [
      { paidKurus: 1_000_000 },
      { basketId: "baska-siparis" },
      { currency: "USD" },
    ]) {
      const { orderId, token } = await started();
      fake.pay(token);
      fake.tampered.set(token, tamper);
      await confirmPayment(token);
      expect((await saved(orderId)).status).toBe("PENDING");
      await db.order.update({
        where: { id: orderId },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
    }
  });
});

describe("kart verisi", () => {
  it("ödeme akışında sunucu kart bilgisi göndermez, almaz, günlüğe yazmaz", async () => {
    const sentBodies: string[] = [];
    const received: string[] = [];
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        sentBodies.push(String(init?.body ?? ""));
        const response = await fake.fetch(input as string, init);
        received.push(await response.clone().text());
        return response;
      },
    );
    const logged: string[] = [];
    const capture = (chunk: string | Uint8Array) => {
      logged.push(String(chunk));
      return true;
    };
    const out = vi.spyOn(process.stdout, "write").mockImplementation(capture);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(capture);
    try {
      const { orderId, token } = await started();
      fake.pay(token);
      await confirmPayment(token);
      const tampered = await started();
      fake.pay(tampered.token);
      fake.tampered.set(tampered.token, { paidKurus: 1 });
      await confirmPayment(tampered.token);
      expect((await saved(orderId)).status).toBe("PAID");
    } finally {
      out.mockRestore();
      err.mockRestore();
    }
    const card = /card|cvc|cvv|expire(Month|Year)|\b\d{13,19}\b/i;
    for (const text of [...sentBodies, ...logged]) {
      expect(text).not.toMatch(card);
    }
    expect(received.join("")).not.toMatch(/cardNumber|cvc/i);
    // Ödeme sayfası iyzico'da: başlatma yanıtı yalnız yönlendirme adresi verir.
    expect(received.some((text) => text.includes("paymentPageUrl"))).toBe(true);
    const order = await db.order.findFirstOrThrow({
      where: { status: "PAID" },
    });
    expect(JSON.stringify(order)).not.toMatch(card);
  });
});
