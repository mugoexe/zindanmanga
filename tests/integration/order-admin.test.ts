import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createAddress, listAddresses } from "@/server/addresses";
import { addToCart } from "@/server/cart";
import { exportUserData } from "@/server/data-export";
import { TERMS_VERSION } from "@/lib/orders";
import { resetDatabase } from "./reset";

// Faz 7 Blok E: sipariş yönetimi, okurun siparişleri ve e-postalar.

const sent = vi.hoisted(
  () => [] as { to: string; subject: string; text: string }[],
);
vi.mock("@/lib/mail", () => ({
  sendMail: vi.fn(
    async (mail: { to: string; subject: string; text: string }) => {
      sent.push(mail);
    },
  ),
}));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { applyPayment, getOwnOrder, listOwnOrders, placeOrder } =
  await import("@/server/orders");
const { cancelOrder, listAdminOrders, setOrderStatus, shipOrder } =
  await import("@/server/order-admin");

let readerId: string;
let staffId: string;
let variantId: string;

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase();
  sent.length = 0;
  readerId = await user("okur");
  staffId = await user("magazaci", "SHOP_MANAGER");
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
          priceKurus: 60000,
          stock: 3,
          weightGrams: 200,
        },
      },
    },
    select: { variants: { select: { id: true } } },
  });
  variantId = product.variants[0]!.id;
});

async function user(
  username: string,
  role: "READER" | "SHOP_MANAGER" = "READER",
) {
  const created = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username, role },
  });
  return created.id;
}

/** Okur bir ürün alır; `paid` ise ödeme de alınmış olur. */
async function order(userId = readerId, paid = true, acceptTerms = false) {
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
  const addressId = (await listAddresses(userId))[0]!.id;
  await addToCart(userId, variantId, 1);
  // 600 TL: kargo ücretsiz.
  const placed = await placeOrder(userId, {
    addressId,
    expectedTotalKurus: 60000,
    ...(acceptTerms ? { acceptTerms: true } : {}),
  });
  if (placed.error) throw new Error(placed.error.code);
  const { id, number } = placed.order!;
  if (paid) {
    await applyPayment(id, {
      kind: "paid",
      paymentId: `odeme-${number}`,
      paidKurus: 60000,
      basketId: id,
      conversationId: id,
      inReview: false,
      items: [],
    });
  }
  return { id, number };
}

const statusOf = async (id: string) =>
  (await db.order.findUniqueOrThrow({ where: { id } })).status;
const stock = async () =>
  (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
    .stock;

describe("sipariş yönetimi", () => {
  it("ödeme alınınca okura 'sipariş alındı' e-postası gider", async () => {
    const { number } = await order();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "okur@example.com",
      subject: `Siparişin alındı (#${number})`,
    });
    expect(sent[0]!.text).toContain("Kara Kule posteri (50×70) × 1");
    expect(sent[0]!.text).toContain(`/hesap/siparisler/${number}`);
  });

  it("'sipariş alındı' e-postası özeti, adresi ve onaylanan sözleşmeyi taşır", async () => {
    await order(readerId, true, true);
    const text = sent[0]!.text;
    expect(text).toContain("Ara toplam: ");
    expect(text).toContain("Kargo: ücretsiz");
    expect(text).toContain("Toplam: ₺600,00");
    expect(text).toContain(
      "Ada Nur Yılmaz\nKazımdirik Mah. 1. Sok. No: 3\nBornova / İzmir",
    );
    expect(text).toContain(`sürüm ${TERMS_VERSION}, onay zamanı`);
    for (const title of [
      "ÖN BİLGİLENDİRME FORMU",
      "MESAFELİ SATIŞ SÖZLEŞMESİ",
      "CAYMA VE İADE KOŞULLARI",
    ]) {
      expect(text).toContain(title);
    }
    expect(text).toContain("14 gün içinde gerekçe göstermeden");
  });

  it("hazırla, kargoya ver, teslim et; her adım geçmişe ve yönetim kaydına yazılır", async () => {
    const { id } = await order();
    // Ödenmiş sipariş hazırlanmadan kargoya verilemez.
    expect(
      (await shipOrder(staffId, id, { carrier: "aras", trackingNo: "AR1" }))
        .error,
    ).toMatchObject({ code: "STATUS_CHANGED" });
    expect((await setOrderStatus(staffId, id, "PREPARING")).error).toBeNull();
    // Aynı işlem ikinci kez yapılamaz (iki yönetici aynı anda).
    expect(
      (await setOrderStatus(staffId, id, "PREPARING")).error,
    ).toMatchObject({ code: "STATUS_CHANGED" });
    expect(
      (
        await shipOrder(staffId, id, {
          carrier: "yurtici",
          trackingNo: "YK123456789",
        })
      ).error,
    ).toBeNull();
    expect(sent.at(-1)).toMatchObject({
      subject: expect.stringContaining("kargoda"),
    });
    expect(sent.at(-1)!.text).toContain("Yurtiçi Kargo");
    expect(sent.at(-1)!.text).toContain("YK123456789");
    expect((await setOrderStatus(staffId, id, "DELIVERED")).error).toBeNull();

    expect(await statusOf(id)).toBe("DELIVERED");
    const shipment = await db.shipment.findFirstOrThrow({
      where: { orderId: id },
    });
    expect(shipment).toMatchObject({ status: "DELIVERED" });
    expect(shipment.deliveredAt).not.toBeNull();
    const events = await db.orderEvent.findMany({
      where: { orderId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((event) => event.to)).toEqual([
      "PENDING",
      "PAID",
      "PREPARING",
      "SHIPPED",
      "DELIVERED",
    ]);
    expect(events.slice(2).every((event) => event.actorId === staffId)).toBe(
      true,
    );
    const audit = await db.auditLog.findMany({
      where: { targetId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((entry) => entry.action)).toEqual([
      "order.status",
      "order.ship",
      "order.status",
    ]);
    // Teslim edilmiş sipariş iptal edilemez.
    expect((await cancelOrder(staffId, id)).error).toMatchObject({
      code: "STATUS_CHANGED",
    });
  });

  it("aynı takip numarası iki siparişe girilemez", async () => {
    const first = await order();
    const other = await user("ikinci");
    const second = await order(other);
    for (const { id } of [first, second]) {
      await setOrderStatus(staffId, id, "PREPARING");
    }
    const input = { carrier: "aras", trackingNo: "AR-777" };
    expect((await shipOrder(staffId, first.id, input)).error).toBeNull();
    expect((await shipOrder(staffId, second.id, input)).error).toMatchObject({
      code: "TRACKING_TAKEN",
    });
    expect(await statusOf(second.id)).toBe("PREPARING");
  });

  it("ödenmiş sipariş iptal edilmez (iade edilir, returns.test.ts)", async () => {
    const { id } = await order();
    expect((await cancelOrder(staffId, id)).error).toMatchObject({
      code: "STATUS_CHANGED",
    });
    expect(await statusOf(id)).toBe("PAID");
  });

  it("bekleyen sipariş iptal edilir, e-posta gitmez", async () => {
    const { id } = await order(readerId, false);
    expect((await cancelOrder(staffId, id)).error).toBeNull();
    expect(await statusOf(id)).toBe("CANCELLED");
    expect(await stock()).toBe(3);
    expect(sent).toHaveLength(0);
  });

  it("yönetim listesi duruma göre süzülür", async () => {
    const paid = await order();
    const pending = await order(await user("ikinci"), false);
    expect((await listAdminOrders()).orders).toHaveLength(2);
    expect((await listAdminOrders("PAID")).orders.map((o) => o.id)).toEqual([
      paid.id,
    ]);
    expect((await listAdminOrders("PENDING")).orders.map((o) => o.id)).toEqual([
      pending.id,
    ]);
  });

  it("okur yalnızca kendi siparişlerini görür (IDOR)", async () => {
    const mine = await order();
    const stranger = await user("yabanci");
    expect((await listOwnOrders(readerId)).orders).toHaveLength(1);
    expect((await listOwnOrders(stranger)).orders).toHaveLength(0);
    expect(await getOwnOrder(readerId, mine.number)).not.toBeNull();
    expect(await getOwnOrder(stranger, mine.number)).toBeNull();
    // Başkasının siparişini imleç olarak vermek de bir şey göstermez.
    expect((await listOwnOrders(stranger, mine.id)).orders).toHaveLength(0);
  });

  it("veri dışa aktarımında siparişler yer alır", async () => {
    const { number } = await order();
    const data = await exportUserData(readerId);
    expect(data.orders).toHaveLength(1);
    expect(data.orders[0]).toMatchObject({ number, status: "PAID" });
    // Her alan kendi verisini taşır (dizinin sırası kaymamış).
    expect(data.addresses).toEqual([
      expect.objectContaining({ city: "İzmir" }),
    ]);
    expect(data.cart).toEqual([]);
    expect(data.moderationDecisions).toEqual([]);
  });
});
