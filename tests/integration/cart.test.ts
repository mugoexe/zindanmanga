import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { SHIPPING } from "@/lib/shipping";
import {
  createAddress,
  deleteAddress,
  listAddresses,
  setDefaultAddress,
  updateAddress,
} from "@/server/addresses";
import {
  addToCart,
  loadCart,
  mergeGuestCart,
  quoteCart,
  setCartQuantity,
} from "@/server/cart";
import { purgeClosedAccounts } from "@/server/account";
import { resetDatabase } from "./reset";

// Faz 7 Blok C: sepet, kupon, kargo ve adres defteri.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  putObject: vi.fn(),
  deleteObject: vi.fn(),
}));

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

let readerId: string;
let otherId: string;
let counter = 0;

beforeEach(async () => {
  await resetDatabase();
  const [reader, other] = await Promise.all(
    ["okur", "baska"].map((username) =>
      db.user.create({
        data: {
          name: username,
          email: `${username}@example.com`,
          username,
        },
      }),
    ),
  );
  readerId = reader!.id;
  otherId = other!.id;
});

async function variant(
  extra: { priceKurus?: number; stock?: number; weightGrams?: number } = {},
  product: { status?: "DRAFT" | "PUBLISHED"; workId?: string } = {},
) {
  const n = ++counter;
  const created = await db.product.create({
    data: {
      name: `Poster ${n}`,
      slug: `poster-${n}`,
      description: "Kuşe kâğıt.",
      category: "POSTER",
      status: product.status ?? "PUBLISHED",
      publishedAt: new Date(),
      workId: product.workId,
      variants: {
        create: {
          sku: `PST-${n}`,
          name: "A3",
          priceKurus: extra.priceKurus ?? 15000,
          stock: extra.stock ?? 10,
          weightGrams: extra.weightGrams ?? 200,
        },
      },
    },
    select: { variants: { select: { id: true } } },
  });
  return created.variants[0]!.id;
}

describe("sepet hesabı", () => {
  it("tutarı güncel fiyatla, kargoyu ağırlıkla hesaplar", async () => {
    const a = await variant({ priceKurus: 12000, weightGrams: 600 });
    const b = await variant({ priceKurus: 5000, weightGrams: 600 });
    const quote = await quoteCart([
      { variantId: a, quantity: 2, seenPriceKurus: 12000 },
      { variantId: b, quantity: 1, seenPriceKurus: 4000 },
    ]);
    expect(quote.amounts).toEqual({
      subtotalKurus: 29000,
      discountKurus: 0,
      // 1800 g: ilk kilogram ve bir ek kilogram.
      shippingKurus: SHIPPING.baseKurus + SHIPPING.perExtraKgKurus,
      totalKurus: 29000 + SHIPPING.baseKurus + SHIPPING.perExtraKgKurus,
    });
    expect(quote.untilFreeShippingKurus).toBe(SHIPPING.freeOverKurus - 29000);
    expect(quote.notices).toEqual([
      { kind: "priceChanged", name: "Poster 2 (A3)", from: 4000, to: 5000 },
    ]);
  });

  it("tükenen, satıştan kalkan ve stoğu yetmeyen satırı söyler", async () => {
    const soldOut = await variant({ stock: 0 });
    const draft = await variant({}, { status: "DRAFT" });
    const few = await variant({ stock: 3 });
    const quote = await quoteCart([
      { variantId: soldOut, quantity: 1 },
      { variantId: draft, quantity: 1 },
      { variantId: few, quantity: 5 },
    ]);
    expect(quote.lines.map((line) => [line.variantId, line.quantity])).toEqual([
      [few, 3],
    ]);
    expect(quote.notices.map((notice) => notice.kind)).toEqual([
      "soldOut",
      "unavailable",
      "limited",
    ]);
  });

  it("kupon uygulanır; geçersizi nedeniyle döner", async () => {
    const a = await variant({ priceKurus: 60000 });
    await db.coupon.createMany({
      data: [
        { code: "YUZDE10", type: "PERCENT", value: 10 },
        {
          code: "ESKI",
          type: "FIXED",
          value: 1000,
          startsAt: new Date("2025-01-01"),
          endsAt: new Date("2025-02-01"),
        },
        { code: "BUYUK", type: "FIXED", value: 1000, minSubtotalKurus: 100000 },
      ],
    });
    const lines = [{ variantId: a, quantity: 1 }];

    const applied = await quoteCart(lines, "YUZDE10");
    expect(applied.coupon).toEqual({ code: "YUZDE10", applied: true });
    // 600 TL - 60 TL = 540 TL: eşiğin üstünde, kargo ücretsiz.
    expect(applied.amounts).toMatchObject({
      discountKurus: 6000,
      shippingKurus: 0,
      totalKurus: 54000,
    });

    for (const [code, problem] of [
      ["ESKI", "EXPIRED"],
      ["BUYUK", "MIN_SUBTOTAL"],
      ["YOKBOYLE", "NOT_FOUND"],
    ] as const) {
      const quote = await quoteCart(lines, code);
      expect(quote.coupon).toEqual({ code, applied: false, problem });
      expect(quote.amounts.discountKurus).toBe(0);
    }
  });

  it("indirim kargo eşiğinin altına düşürürse kargo alınır", async () => {
    const a = await variant({ priceKurus: 52000 });
    await db.coupon.create({
      data: { code: "ON", type: "PERCENT", value: 10 },
    });
    const quote = await quoteCart([{ variantId: a, quantity: 1 }], "ON");
    expect(quote.amounts.shippingKurus).toBe(SHIPPING.baseKurus);
  });

  it("kişi başı sınır, iptal edilmemiş siparişlerle sayılır", async () => {
    const a = await variant({ priceKurus: 20000 });
    const coupon = await db.coupon.create({
      data: { code: "TEK", type: "FIXED", value: 1000 },
    });
    await db.order.create({
      data: {
        userId: readerId,
        subtotalKurus: 20000,
        shippingKurus: 0,
        discountKurus: 1000,
        totalKurus: 19000,
        couponId: coupon.id,
        couponCode: "TEK",
        addressSnapshot: {},
        contactEmail: "okur@example.com",
      },
    });
    const lines = [{ variantId: a, quantity: 1 }];
    expect((await quoteCart(lines, "TEK", readerId)).coupon).toMatchObject({
      applied: false,
      problem: "USER_LIMIT",
    });
    expect((await quoteCart(lines, "TEK", otherId)).coupon).toMatchObject({
      applied: true,
    });
  });
});

describe("hesaptaki sepet", () => {
  it("eklenen adet toplanır ve stoğa iner", async () => {
    const a = await variant({ stock: 4 });
    expect(await addToCart(readerId, a, 3)).toMatchObject({ quantity: 3 });
    expect(await addToCart(readerId, a, 3)).toMatchObject({ quantity: 4 });
    const soldOut = await variant({ stock: 0 });
    expect((await addToCart(readerId, soldOut, 1)).error?.code).toBe(
      "OUT_OF_STOCK",
    );
    const draft = await variant({}, { status: "DRAFT" });
    expect((await addToCart(readerId, draft, 1)).error?.status).toBe(404);
  });

  it("açılınca stok ve fiyat değişikliğini sepete yazar, uyarı bir kez", async () => {
    const a = await variant({ priceKurus: 10000, stock: 5 });
    await addToCart(readerId, a, 5);
    await db.productVariant.update({
      where: { id: a },
      data: { priceKurus: 11000, stock: 2 },
    });
    const first = await loadCart(readerId);
    expect(first.notices.map((notice) => notice.kind)).toEqual([
      "limited",
      "priceChanged",
    ]);
    expect(first.lines[0]).toMatchObject({
      quantity: 2,
      unitPriceKurus: 11000,
    });
    expect((await loadCart(readerId)).notices).toEqual([]);

    await db.productVariant.update({ where: { id: a }, data: { stock: 0 } });
    expect((await loadCart(readerId)).lines).toEqual([]);
    expect(await db.cartItem.count()).toBe(0);
  });

  it("başkasının sepetine dokunulmaz", async () => {
    const a = await variant();
    await addToCart(otherId, a, 2);
    expect((await setCartQuantity(readerId, a, 5)).error?.status).toBe(404);
    await setCartQuantity(readerId, a, 0);
    expect(
      await db.cartItem.findFirstOrThrow({ select: { quantity: true } }),
    ).toEqual({ quantity: 2 });
    await setCartQuantity(otherId, a, 0);
    expect(await db.cartItem.count()).toBe(0);
  });

  it("misafir sepeti girişte eklenir, satışta olmayan atlanır", async () => {
    const a = await variant({ stock: 10 });
    const draft = await variant({}, { status: "DRAFT" });
    await addToCart(readerId, a, 1);
    await mergeGuestCart(readerId, [
      { variantId: a, quantity: 2 },
      { variantId: draft, quantity: 1 },
    ]);
    const cart = await loadCart(readerId);
    expect(cart.lines.map((line) => [line.variantId, line.quantity])).toEqual([
      [a, 3],
    ]);
  });
});

describe("adres defteri", () => {
  const input = (label: string, isDefault = false) => ({
    label,
    fullName: "Ada Yılmaz",
    phone: "05321234567",
    city: "İzmir",
    district: "Bornova",
    line: "Kazımdirik Mah. 1. Sok. No: 3",
    postalCode: undefined,
    isDefault,
  });

  it("ilk adres varsayılan olur, varsayılan tek kalır", async () => {
    await createAddress(readerId, input("Ev"));
    await createAddress(readerId, input("İş", true));
    await createAddress(readerId, input("Yazlık"));
    const list = await listAddresses(readerId);
    expect(list.map((item) => [item.label, item.isDefault])).toEqual([
      ["İş", true],
      ["Ev", false],
      ["Yazlık", false],
    ]);
    await setDefaultAddress(readerId, list[2]!.id);
    expect(
      (await listAddresses(readerId)).filter((item) => item.isDefault),
    ).toMatchObject([{ label: "Yazlık" }]);
  });

  it("varsayılan silinince en eski kalan varsayılan olur", async () => {
    await createAddress(readerId, input("Ev"));
    await createAddress(readerId, input("İş"));
    const [home] = await listAddresses(readerId);
    await deleteAddress(readerId, home!.id);
    expect(await listAddresses(readerId)).toMatchObject([
      { label: "İş", isDefault: true },
    ]);
  });

  it("başkasının adresi bulunamaz", async () => {
    await createAddress(otherId, input("Ev"));
    const [address] = await listAddresses(otherId);
    const id = address!.id;
    for (const result of [
      await updateAddress(readerId, id, input("Değişti")),
      await setDefaultAddress(readerId, id),
      await deleteAddress(readerId, id),
    ]) {
      expect(result.error?.status).toBe(404);
    }
    expect(await listAddresses(otherId)).toMatchObject([{ label: "Ev" }]);
  });

  it("en fazla 10 adres", async () => {
    for (let i = 0; i < 10; i += 1) {
      expect((await createAddress(readerId, input(`A${i}`))).error).toBeNull();
    }
    expect((await createAddress(readerId, input("Fazla"))).error?.code).toBe(
      "ADDRESS_LIMIT",
    );
  });
});

describe("hesap silme", () => {
  it("adres ve sepet silinir; esere bağlı ürün satıştan kalkar", async () => {
    const author = await db.user.create({
      data: {
        name: "Yazar",
        email: "yazar@example.com",
        username: "yazar",
        role: "AUTHOR",
        deletedAt: new Date("2026-01-01"),
      },
    });
    const work = await db.work.create({
      data: {
        authorId: author.id,
        title: "Kara Kule",
        slug: "kara-kule",
        synopsis: "",
        genreSlug: "fantastik",
        ageRating: "GENERAL",
        status: "PUBLISHED",
        publishedAt: new Date(),
        originalConfirmedAt: new Date(),
      },
    });
    const a = await variant({}, { workId: work.id, status: "DRAFT" });
    await db.product.updateMany({
      where: { workId: work.id },
      data: {
        status: "PUBLISHED",
        licensedById: author.id,
        licensedAt: new Date(),
        licenseReference: "E-posta, 1 Aralık",
      },
    });
    await addToCart(author.id, await variant(), 1);
    await createAddress(author.id, input());

    expect(await purgeClosedAccounts(new Date())).toBe(1);

    const product = await db.product.findFirstOrThrow({
      where: { variants: { some: { id: a } } },
    });
    expect(product).toMatchObject({
      status: "ARCHIVED",
      workId: null,
      licensedById: null,
    });
    expect(await db.work.count()).toBe(0);
    expect(await db.address.count({ where: { userId: author.id } })).toBe(0);
    expect(await db.cart.count({ where: { userId: author.id } })).toBe(0);

    function input() {
      return {
        label: "Ev",
        fullName: "Yazar",
        phone: "05321234567",
        city: "İzmir",
        district: "Bornova",
        line: "Bir sokak",
        postalCode: undefined,
        isDefault: false,
      };
    }
  });
});
