import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { orderAmounts } from "@/lib/money";
import { resetDatabase } from "./reset";

// Mağaza şemasının veritabanında duran kuralları (Faz 7 Blok A). Uygulama
// katmanı da denetleyecek; bunlar son savunma.

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

beforeEach(resetDatabase);

let counter = 0;
async function user(name = "Okur") {
  counter++;
  return db.user.create({
    data: {
      name,
      email: `kisi${counter}@example.com`,
      username: `kisi${counter}`,
    },
  });
}

async function work(authorId: string) {
  return db.work.create({
    data: {
      authorId,
      title: "Kara Kule",
      slug: `kara-kule-${++counter}`,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: new Date(),
    },
  });
}

const now = new Date();
const product = (slug: string, extra: object = {}) => ({
  name: "Kule Posteri",
  slug,
  description: "A3 baskı.",
  category: "POSTER" as const,
  ...extra,
});
const published = { status: "PUBLISHED" as const, publishedAt: now };

async function variant(stock = 1, priceKurus = 9990) {
  const created = await db.product.create({
    data: {
      ...product(`urun-${++counter}`),
      ...published,
      variants: {
        create: { sku: `SKU-${counter}`, name: "A3", priceKurus, stock },
      },
    },
    include: { variants: true },
  });
  return created.variants[0]!;
}

async function order(userId: string, extra: object = {}) {
  return db.order.create({
    data: {
      userId,
      ...orderAmounts([{ unitPriceKurus: 9990, quantity: 1 }], 4990),
      addressSnapshot: { city: "İstanbul" },
      contactEmail: "okur@example.com",
      ...extra,
    },
  });
}

describe("telifli ürün çizgisi", () => {
  it("esere bağlı ürün yazar onayı olmadan yayımlanamaz", async () => {
    const author = await user("Yazar");
    const { id: workId } = await work(author.id);
    await expect(
      db.product.create({
        data: { ...product("p1", { workId }), ...published },
      }),
    ).rejects.toThrow(/Product_licensed/);
    // Taslak olarak durabilir; onay gelince yayımlanır.
    const draft = await db.product.create({
      data: product("p2", { workId }),
    });
    const approved = await db.product.update({
      where: { id: draft.id },
      data: {
        ...published,
        licensedById: author.id,
        licensedAt: now,
        licenseReference: "Yazarın e-postayla onayı, 2026-12-22",
      },
    });
    expect(approved.status).toBe("PUBLISHED");
  });

  it("onayı eserin yazarından başkası veremez", async () => {
    const author = await user("Yazar");
    const stranger = await user("Başkası");
    const { id: workId } = await work(author.id);
    await expect(
      db.product.create({
        data: {
          ...product("p3", { workId }),
          licensedById: stranger.id,
          licensedAt: now,
          licenseReference: "sahte",
        },
      }),
    ).rejects.toThrow(/eserin yazarından/);
  });

  it("platformun kendi tasarımı eser bağı olmadan yayımlanır", async () => {
    const own = await db.product.create({
      data: { ...product("zindan-cikartma"), ...published },
    });
    expect(own.workId).toBeNull();
  });

  it("ürünü olan eser silinemez", async () => {
    const author = await user("Yazar");
    const { id: workId } = await work(author.id);
    await db.product.create({ data: product("p4", { workId }) });
    await expect(db.work.delete({ where: { id: workId } })).rejects.toThrow();
  });
});

describe("fiyat ve stok", () => {
  it("fiyat sıfır olamaz, stok eksiye düşmez", async () => {
    await expect(variant(1, 0)).rejects.toThrow(/price_positive/);
    const { id } = await variant(1);
    await expect(
      db.productVariant.update({
        where: { id },
        data: { stock: { decrement: 2 } },
      }),
    ).rejects.toThrow(/stock_nonnegative/);
  });

  it("son ürünü aynı anda iki sipariş alamaz", async () => {
    const { id } = await variant(1);
    const results = await Promise.allSettled(
      [1, 2].map(() =>
        db.productVariant.update({
          where: { id },
          data: { stock: { decrement: 1 } },
        }),
      ),
    );
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    const { stock } = await db.productVariant.findUniqueOrThrow({
      where: { id },
    });
    expect(stock).toBe(0);
  });

  it("sepette adet 1-99", async () => {
    const buyer = await user();
    const { id: variantId } = await variant(5);
    const cart = await db.cart.create({ data: { userId: buyer.id } });
    await expect(
      db.cartItem.create({
        data: { cartId: cart.id, variantId, quantity: 0, seenPriceKurus: 9990 },
      }),
    ).rejects.toThrow(/quantity_range/);
    await db.cartItem.create({
      data: { cartId: cart.id, variantId, quantity: 2, seenPriceKurus: 9990 },
    });
  });
});

describe("sipariş", () => {
  it("toplam parçalarından oluşur, indirim ara toplamı aşamaz", async () => {
    const buyer = await user();
    await expect(order(buyer.id, { totalKurus: 1 })).rejects.toThrow(
      /Order_total/,
    );
    await expect(
      order(buyer.id, {
        discountKurus: 20000,
        totalKurus: 9990 + 4990 - 20000,
      }),
    ).rejects.toThrow(/Order_/);
    const created = await order(buyer.id);
    expect(created.totalKurus).toBe(14980);
    expect(created.number).toBeGreaterThan(0);
  });

  it("ödendi sayılan sipariş işlem numarası taşır; aynı ödeme iki kez işlenmez", async () => {
    const buyer = await user();
    const placed = await order(buyer.id);
    await expect(
      db.order.update({ where: { id: placed.id }, data: { status: "PAID" } }),
    ).rejects.toThrow(/Order_paid/);
    await db.order.update({
      where: { id: placed.id },
      data: { status: "PAID", paidAt: now, paymentRef: "odeme-1" },
    });
    const other = await order(buyer.id);
    await expect(
      db.order.update({
        where: { id: other.id },
        data: { status: "PAID", paidAt: now, paymentRef: "odeme-1" },
      }),
    ).rejects.toThrow();
  });

  it("iptal zamanı yalnızca iptal edilen siparişte", async () => {
    const buyer = await user();
    await expect(order(buyer.id, { status: "CANCELLED" })).rejects.toThrow(
      /Order_cancelled/,
    );
    await order(buyer.id, { status: "CANCELLED", cancelledAt: now });
  });

  it("ürün silinse de sipariş kalemi adını ve fiyatını korur; siparişi olan kullanıcı silinemez", async () => {
    const buyer = await user();
    const bought = await variant(3);
    const placed = await order(buyer.id, {
      items: {
        create: {
          variantId: bought.id,
          productName: "Kule Posteri",
          variantName: "A3",
          sku: bought.sku,
          unitPriceKurus: 9990,
          quantity: 1,
        },
      },
    });
    await db.product.delete({ where: { id: bought.productId } });
    const [item] = await db.orderItem.findMany({
      where: { orderId: placed.id },
    });
    expect(item).toMatchObject({
      variantId: null,
      productName: "Kule Posteri",
      unitPriceKurus: 9990,
    });
    await expect(db.user.delete({ where: { id: buyer.id } })).rejects.toThrow();
  });
});

describe("kupon, adres, inceleme", () => {
  it("kupon kodu büyük/küçük harf ayırmaz; yüzde 100'ü aşamaz", async () => {
    await db.coupon.create({
      data: { code: "YAZ10", type: "PERCENT", value: 10 },
    });
    await expect(
      db.coupon.create({ data: { code: "yaz10", type: "FIXED", value: 500 } }),
    ).rejects.toThrow();
    await expect(
      db.coupon.create({
        data: { code: "ASIRI", type: "PERCENT", value: 150 },
      }),
    ).rejects.toThrow(/percent_range/);
    await expect(
      db.coupon.create({
        data: {
          code: "BITTI",
          type: "FIXED",
          value: 500,
          maxUses: 1,
          usedCount: 2,
        },
      }),
    ).rejects.toThrow(/Coupon_uses/);
  });

  it("kullanıcı başına tek varsayılan adres", async () => {
    const buyer = await user();
    const address = (label: string, isDefault: boolean) => ({
      userId: buyer.id,
      label,
      fullName: "Ada Okur",
      phone: "05550000000",
      city: "İzmir",
      district: "Konak",
      line: "Örnek Sk. 1",
      isDefault,
    });
    await db.address.create({ data: address("Ev", true) });
    await db.address.create({ data: address("İş", false) });
    await expect(
      db.address.create({ data: address("Yazlık", true) }),
    ).rejects.toThrow();
  });

  it("ürün başına kişi başı tek inceleme, puan 1-5", async () => {
    const buyer = await user();
    const { productId } = await variant(1);
    const review = (rating: number) => ({
      productId,
      userId: buyer.id,
      rating,
      body: "Baskı kalitesi iyi.",
    });
    await expect(db.productReview.create({ data: review(6) })).rejects.toThrow(
      /rating_range/,
    );
    await db.productReview.create({ data: review(5) });
    await expect(
      db.productReview.create({ data: review(4) }),
    ).rejects.toThrow();
  });
});
