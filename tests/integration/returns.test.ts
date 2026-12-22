import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createAddress, listAddresses } from "@/server/addresses";
import { addToCart, quoteCart } from "@/server/cart";
import { FakeIyzico } from "../fake-iyzico";
import { resetDatabase } from "./reset";

// Faz 7 Blok F: iade talebi, iyzico ile para iadesi, fatura ve sözleşme onayı.

vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return {
    env: {
      ...actual.env,
      IYZICO_BASE_URL: "http://iyzico.test",
      IYZICO_API_KEY: "sahte-api",
      IYZICO_SECRET_KEY: "sahte-gizli",
      CLAMAV_URL: undefined,
    },
  };
});
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
const sent = vi.hoisted(() => [] as { subject: string; text: string }[]);
vi.mock("@/lib/mail", () => ({
  sendMail: vi.fn(async (mail: { subject: string; text: string }) => {
    sent.push(mail);
  }),
}));
const store = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("@/lib/storage", () => ({
  putObject: vi.fn(async (key: string, body: Buffer) => {
    store.set(key, new Uint8Array(body));
  }),
  getObject: vi.fn(async (key: string) => store.get(key) ?? null),
  deleteObject: vi.fn(async (key: string) => {
    store.delete(key);
  }),
}));

const { placeOrder } = await import("@/server/orders");
const { confirmPayment, startPayment } = await import("@/server/payments");
const { setOrderStatus, shipOrder, cancelOrder } =
  await import("@/server/order-admin");
const { refundOrder } = await import("@/server/refunds");
const { approveReturn, rejectReturn, requestReturn } =
  await import("@/server/returns");
const { attachInvoice, readInvoice } = await import("@/server/invoices");

let fake: FakeIyzico;
let readerId: string;
let staffId: string;
let variantId: string;
let couponId: string;

afterAll(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  sent.length = 0;
  store.clear();
  fake = new FakeIyzico("http://iyzico.test");
  vi.stubGlobal("fetch", fake.fetch);
  const [reader, staff] = await Promise.all([
    db.user.create({
      data: { name: "okur", email: "okur@example.com", username: "okur" },
    }),
    db.user.create({
      data: {
        name: "magazaci",
        email: "magazaci@example.com",
        username: "magazaci",
        role: "SHOP_MANAGER",
      },
    }),
  ]);
  readerId = reader.id;
  staffId = staff.id;
  const product = await db.product.create({
    data: {
      name: "Kara Kule posteri",
      slug: "kara-kule-posteri",
      description: "Kuşe.",
      category: "POSTER",
      status: "PUBLISHED",
      publishedAt: new Date(),
      variants: {
        create: {
          sku: "KK-50",
          name: "50×70",
          priceKurus: 20000,
          stock: 5,
          weightGrams: 200,
        },
      },
    },
    select: { variants: { select: { id: true } } },
  });
  variantId = product.variants[0]!.id;
  couponId = (
    await db.coupon.create({
      data: { code: "KULE10", type: "FIXED", value: 1000, maxUses: 5 },
    })
  ).id;
  await createAddress(readerId, {
    label: "Ev",
    fullName: "Ada Nur Yılmaz",
    phone: "05321234567",
    city: "İzmir",
    district: "Bornova",
    line: "Kazımdirik Mah. 1. Sok. No: 3",
    postalCode: undefined,
    isDefault: true,
  });
});

/** İki adet, kuponlu, kargolu ödenmiş sipariş: iyzico'da üç satır (ürün, kargo). */
async function paidOrder(code: string | null = "KULE10") {
  const coupon = code ?? undefined;
  await addToCart(readerId, variantId, 2);
  const addressId = (await listAddresses(readerId))[0]!.id;
  const quote = await quoteCart([{ variantId, quantity: 2 }], coupon, readerId);
  const placed = await placeOrder(readerId, {
    addressId,
    coupon,
    expectedTotalKurus: quote.amounts.totalKurus,
    acceptTerms: true,
  });
  if (!placed.order) throw new Error(placed.error?.code);
  const payment = await startPayment(placed.order, {
    userId: readerId,
    ip: "10.0.0.1",
  });
  const token = payment!.url.split("/").at(-1)!;
  fake.pay(token);
  await confirmPayment(token);
  return { id: placed.order.id, number: placed.order.number };
}

const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const stock = async () =>
  (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
    .stock;
const couponUses = async () =>
  (await db.coupon.findUniqueOrThrow({ where: { id: couponId } })).usedCount;

describe("iade", () => {
  it("ödeme satırları ve sözleşme onayı siparişe kaydedilir", async () => {
    const { id } = await paidOrder();
    const order = await orderOf(id);
    expect(order.termsVersion).toBe("2026-12-23");
    expect(order.termsAcceptedAt).not.toBeNull();
    const items = order.paymentItems as { paidKurus: number }[];
    expect(items.length).toBe(2);
    expect(items.reduce((sum, item) => sum + item.paidKurus, 0)).toBe(
      order.totalKurus,
    );
  });

  it("kargoya çıkmamış siparişin iadesi: tutarın tamamı, stok ve kupon geri", async () => {
    const { id } = await paidOrder();
    expect(await stock()).toBe(3);
    expect(await couponUses()).toBe(1);
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toBeNull();
    const order = await orderOf(id);
    expect(order).toMatchObject({
      status: "REFUNDED",
      refundedKurus: order.totalKurus,
      refundLockedAt: null,
    });
    expect(fake.refunds.reduce((sum, r) => sum + r.kurus, 0)).toBe(
      order.totalKurus,
    );
    expect(await stock()).toBe(5);
    expect(await couponUses()).toBe(0);
    expect(sent.at(-1)!.subject).toContain("iade edildi");
    // İkinci kez iade edilemez.
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toMatchObject({
      code: "STATUS_CHANGED",
    });
    expect(fake.refunds).toHaveLength(2);
    const audit = await db.auditLog.findFirst({
      where: { targetId: id, action: "order.refund" },
    });
    expect(audit?.actorId).toBe(staffId);
  });

  it("yarıda kalan iade yeniden başlatılınca yalnızca kalan satır gider", async () => {
    const { id } = await paidOrder();
    fake.refundsBeforeFailure = 1;
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toMatchObject({
      code: "REFUND_FAILED",
    });
    let order = await orderOf(id);
    expect(order.status).toBe("PAID");
    expect(order.refundedKurus).toBe(fake.refunds[0]!.kurus);
    expect(order.refundLockedAt).toBeNull();
    // Yarıda kalırken stok dönmez.
    expect(await stock()).toBe(3);

    fake.refundsBeforeFailure = Number.POSITIVE_INFINITY;
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toBeNull();
    order = await orderOf(id);
    expect(order).toMatchObject({
      status: "REFUNDED",
      refundedKurus: order.totalKurus,
    });
    const transactions = fake.refunds.map((r) => r.transactionId);
    expect(new Set(transactions).size).toBe(transactions.length);
  });

  it("iki yönetici aynı anda iade başlatırsa para bir kez gider", async () => {
    const { id } = await paidOrder();
    const results = await Promise.all([
      refundOrder(staffId, id, "10.0.0.2"),
      refundOrder(staffId, id, "10.0.0.3"),
    ]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.code).toMatch(
      /REFUND_IN_PROGRESS|STATUS_CHANGED/,
    );
    const order = await orderOf(id);
    expect(fake.refunds.reduce((sum, r) => sum + r.kurus, 0)).toBe(
      order.totalKurus,
    );
  });

  it("iade sürerken durum değiştirilemez", async () => {
    const { id } = await paidOrder();
    await db.order.update({
      where: { id },
      data: { refundLockedAt: new Date() },
    });
    expect(
      (await setOrderStatus(staffId, id, "PREPARING")).error,
    ).toMatchObject({ code: "STATUS_CHANGED" });
  });

  it("ödenmiş sipariş iptal edilmez, iade edilir", async () => {
    const { id } = await paidOrder();
    expect((await cancelOrder(staffId, id)).error).toMatchObject({
      code: "STATUS_CHANGED",
    });
  });

  it("kargodaki siparişin iadesinde stok kendiliğinden artmaz", async () => {
    const { id } = await paidOrder();
    await setOrderStatus(staffId, id, "PREPARING");
    await shipOrder(staffId, id, { carrier: "aras", trackingNo: "AR-1" });
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toBeNull();
    expect((await orderOf(id)).status).toBe("REFUNDED");
    expect(await stock()).toBe(3);
  });

  it("ödeme satırları olmayan eski sipariş elle iade edilir", async () => {
    const { id } = await paidOrder();
    await db.order.update({ where: { id }, data: { paymentItems: [] } });
    expect((await refundOrder(staffId, id, "10.0.0.2")).error).toMatchObject({
      code: "REFUND_MANUAL",
    });
  });
});

describe("iade talebi", () => {
  it("okur talep açar, yönetim onaylayınca para iade edilir ve talep kapanır", async () => {
    const { id, number } = await paidOrder();
    const input = { reason: "CHANGED_MIND" as const, details: "" };
    expect((await requestReturn(readerId, number, input)).error).toBeNull();
    // Aynı sipariş için ikinci açık talep yok.
    expect((await requestReturn(readerId, number, input)).error).toMatchObject({
      code: "RETURN_OPEN",
    });
    const request = await db.returnRequest.findFirstOrThrow({
      where: { orderId: id },
    });
    expect(request.details).toBeNull();
    expect(
      (await approveReturn(staffId, request.id, "10.0.0.2")).error,
    ).toBeNull();
    expect(
      await db.returnRequest.findUniqueOrThrow({ where: { id: request.id } }),
    ).toMatchObject({ status: "REFUNDED", decidedById: staffId });
    expect((await orderOf(id)).status).toBe("REFUNDED");
    // Kapanmış siparişe yeni talep açılamaz.
    expect((await requestReturn(readerId, number, input)).error).toMatchObject({
      code: "STATUS_CHANGED",
    });
  });

  it("ret gerekçesi okura e-postayla gider; okur yeniden talep açabilir", async () => {
    const { number } = await paidOrder();
    await requestReturn(readerId, number, { reason: "DAMAGED" });
    const request = await db.returnRequest.findFirstOrThrow();
    const note = "Fotoğrafta hasar görünmüyor, lütfen fotoğraf ekle.";
    expect((await rejectReturn(staffId, request.id, note)).error).toBeNull();
    expect(sent.at(-1)!.text).toContain(note);
    expect((await rejectReturn(staffId, request.id, note)).error).toMatchObject(
      { code: "STATUS_CHANGED" },
    );
    expect(
      (await requestReturn(readerId, number, { reason: "DAMAGED" })).error,
    ).toBeNull();
  });

  it("başkasının siparişine talep açılamaz (IDOR)", async () => {
    const { number } = await paidOrder();
    const stranger = await db.user.create({
      data: { name: "y", email: "y@example.com", username: "yabanci" },
    });
    expect(
      (await requestReturn(stranger.id, number, { reason: "OTHER" })).error,
    ).toMatchObject({ code: "NOT_FOUND" });
  });

  it("teslimden 14 gün sonra talep açılamaz", async () => {
    const { id, number } = await paidOrder();
    await setOrderStatus(staffId, id, "PREPARING");
    await shipOrder(staffId, id, { carrier: "aras", trackingNo: "AR-2" });
    await setOrderStatus(staffId, id, "DELIVERED");
    const later = new Date(Date.now() + 15 * 24 * 60 * 60_000);
    expect(
      (await requestReturn(readerId, number, { reason: "OTHER" }, later)).error,
    ).toMatchObject({ code: "RETURN_WINDOW" });
    const soon = new Date(Date.now() + 13 * 24 * 60 * 60_000);
    expect(
      (await requestReturn(readerId, number, { reason: "OTHER" }, soon)).error,
    ).toBeNull();
  });
});

describe("fatura", () => {
  const pdf = (text = "%PDF-1.7 sahte") =>
    new File([text], "fatura.pdf", { type: "application/pdf" });

  it("PDF yüklenir, okura e-posta gider, yeniden yüklenen eskisinin yerine geçer", async () => {
    const { id } = await paidOrder();
    expect(
      (await attachInvoice(staffId, id, "ZDN2026000001", pdf())).error,
    ).toBeNull();
    expect(sent.at(-1)!.subject).toContain("Faturan hazır");
    const first = (await orderOf(id)).invoiceKey!;
    expect(store.has(first)).toBe(true);
    const mails = sent.length;
    expect(
      (await attachInvoice(staffId, id, "ZDN2026000002", pdf("%PDF-1.7 yeni")))
        .error,
    ).toBeNull();
    expect(sent.length).toBe(mails);
    expect(store.has(first)).toBe(false);
    const invoice = await readInvoice(id);
    expect(invoice?.number).toBe("ZDN2026000002");
    expect(new TextDecoder().decode(invoice!.data)).toBe("%PDF-1.7 yeni");
  });

  it("PDF olmayan dosya ve aynı fatura numarası reddedilir", async () => {
    const first = await paidOrder();
    expect(
      (
        await attachInvoice(
          staffId,
          first.id,
          "ZDN1",
          new File(["<html>"], "x.pdf", { type: "application/pdf" }),
        )
      ).error,
    ).toMatchObject({ code: "INVOICE_FILE" });
    await attachInvoice(staffId, first.id, "ZDN2026000009", pdf());
    const second = await paidOrder(null);
    expect(
      (await attachInvoice(staffId, second.id, "ZDN2026000009", pdf())).error,
    ).toMatchObject({ code: "INVOICE_NUMBER_TAKEN" });
    expect(store.size).toBe(1);
  });
});
