import { describe, expect, it } from "vitest";
import { OrderStatus } from "@/generated/prisma/enums";
import {
  couponDiscount,
  formatKurus,
  kurusToInput,
  orderAmounts,
  parseTl,
} from "@/lib/money";
import {
  categoryOf,
  LOW_STOCK,
  priceSummary,
  stockState,
  workSlugFrom,
} from "@/lib/shop";
import {
  catalogPath,
  catalogSchema,
  newVariantSchema,
  productSchema,
  variantSchema,
} from "@/lib/validators/shop";
import {
  canTransition,
  holdsStock,
  isFinal,
  isPaid,
  nextStatuses,
} from "@/lib/order-status";

describe("para", () => {
  it("kuruş TL olarak biçimlenir", () => {
    expect(formatKurus(12990)).toBe("₺129,90");
    expect(formatKurus(100000)).toBe("₺1.000,00");
    expect(formatKurus(0)).toBe("₺0,00");
  });

  it("yüzde kupon aşağı yuvarlanır, alt sınırın altında uygulanmaz", () => {
    const yuzde = { type: "PERCENT" as const, value: 15, minSubtotalKurus: 0 };
    expect(couponDiscount(9999, yuzde)).toBe(1499);
    expect(couponDiscount(9999, { ...yuzde, minSubtotalKurus: 10000 })).toBe(0);
    expect(couponDiscount(10000, { ...yuzde, minSubtotalKurus: 10000 })).toBe(
      1500,
    );
  });

  it("sabit indirim ara toplamı aşamaz", () => {
    const sabit = { type: "FIXED" as const, value: 5000, minSubtotalKurus: 0 };
    expect(couponDiscount(3000, sabit)).toBe(3000);
    expect(couponDiscount(8000, sabit)).toBe(5000);
  });

  it("sipariş tutarı kalemlerden ve kargodan hesaplanır", () => {
    const items = [
      { unitPriceKurus: 12990, quantity: 2 },
      { unitPriceKurus: 4500, quantity: 1 },
    ];
    expect(orderAmounts(items, 4990)).toEqual({
      subtotalKurus: 30480,
      shippingKurus: 4990,
      discountKurus: 0,
      totalKurus: 35470,
    });
    expect(
      orderAmounts(items, 0, {
        type: "PERCENT",
        value: 10,
        minSubtotalKurus: 0,
      }).totalKurus,
    ).toBe(30480 - 3048);
  });
});

describe("sipariş durumları", () => {
  it("ileri giden yol: beklemede → ödendi → hazırlanıyor → kargolandı → teslim", () => {
    const path = [
      OrderStatus.PENDING,
      OrderStatus.PAID,
      OrderStatus.PREPARING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
    ];
    for (let index = 1; index < path.length; index++) {
      expect(canTransition(path[index - 1]!, path[index]!)).toBe(true);
    }
  });

  it("geri dönüş ve atlama yok", () => {
    expect(canTransition("SHIPPED", "PREPARING")).toBe(false);
    expect(canTransition("PENDING", "SHIPPED")).toBe(false);
    expect(canTransition("PAID", "DELIVERED")).toBe(false);
    expect(canTransition("PAID", "PAID")).toBe(false);
  });

  it("kargodan önce iptal, kargodan sonra iade", () => {
    for (const from of ["PENDING", "PAID", "PREPARING"] as const) {
      expect(canTransition(from, "CANCELLED"), from).toBe(true);
    }
    expect(canTransition("SHIPPED", "CANCELLED")).toBe(false);
    expect(canTransition("SHIPPED", "REFUNDED")).toBe(true);
    expect(canTransition("DELIVERED", "REFUNDED")).toBe(true);
    expect(canTransition("PENDING", "REFUNDED")).toBe(false);
  });

  it("iptal ve iade son durumdur; her durumun kuralı tanımlı", () => {
    for (const status of Object.values(OrderStatus)) {
      expect(Array.isArray(nextStatuses(status)), status).toBe(true);
    }
    expect(isFinal("CANCELLED")).toBe(true);
    expect(isFinal("REFUNDED")).toBe(true);
    expect(isFinal("DELIVERED")).toBe(false);
  });

  it("ödeme ve stok ayrımı", () => {
    expect(isPaid("PENDING")).toBe(false);
    expect(isPaid("PAID")).toBe(true);
    expect(isPaid("CANCELLED")).toBe(false);
    expect(holdsStock("PENDING")).toBe(true);
    expect(holdsStock("CANCELLED")).toBe(false);
    expect(holdsStock("REFUNDED")).toBe(false);
  });
});

describe("katalog kuralları", () => {
  it("formdaki TL tutarı kuruşa çevrilir", () => {
    expect(parseTl("129")).toBe(12900);
    expect(parseTl("129,9")).toBe(12990);
    expect(parseTl(" ₺129,90 ")).toBe(12990);
    expect(parseTl("1.299,90")).toBe(129990);
    expect(parseTl("0,01")).toBe(1);
    for (const bad of ["", "12.5", "1,999", "-5", "abc", "1.29,90", "12,"]) {
      expect(parseTl(bad), bad).toBeNull();
    }
    expect(kurusToInput(12990)).toBe("129,90");
    expect(kurusToInput(5)).toBe("0,05");
    expect(parseTl(kurusToInput(129990))).toBe(129990);
  });

  it("stok durumu", () => {
    expect(stockState(0)).toEqual({ kind: "out" });
    expect(stockState(3)).toEqual({ kind: "low", count: 3 });
    expect(stockState(LOW_STOCK + 1)).toEqual({ kind: "in" });
  });

  it("listede en düşük fiyat; tümü tükendiyse tükendi", () => {
    expect(priceSummary([])).toBeNull();
    expect(
      priceSummary([
        { priceKurus: 16990, stock: 0 },
        { priceKurus: 9990, stock: 4 },
      ]),
    ).toEqual({ minKurus: 9990, isRange: true, isSoldOut: false });
    expect(priceSummary([{ priceKurus: 4990, stock: 0 }])).toEqual({
      minKurus: 4990,
      isRange: false,
      isSoldOut: true,
    });
  });

  it("eser adresinden adres parçası çıkar", () => {
    expect(
      workSlugFrom("https://zindan.example/eser/kara-kule?sira=yeni"),
    ).toBe("kara-kule");
    expect(workSlugFrom("/eser/kara-kule")).toBe("kara-kule");
    expect(workSlugFrom(" Kara-Kule ")).toBe("kara-kule");
    expect(workSlugFrom("")).toBe("");
  });

  it("kategori adresi Türkçe, bozuk olan yok sayılır", () => {
    expect(categoryOf("cikartma")).toBe("STICKER");
    expect(
      catalogSchema.parse({ kategori: "STICKER" }).kategori,
    ).toBeUndefined();
    expect(catalogSchema.parse({ kategori: "poster" }).kategori).toBe("poster");
    expect(catalogPath({ kategori: "giyim" })).toBe("/magaza?kategori=giyim");
    expect(catalogPath({})).toBe("/magaza");
  });

  it("seçenek formu: sunucu, istemcinin çıktısını yeniden doğrulayabilir", () => {
    const parsed = newVariantSchema.parse({
      sku: "th-ps-a3",
      name: "A3",
      price: "99,90",
      stock: "25",
      weightGrams: "120",
    });
    expect(parsed).toEqual({
      sku: "TH-PS-A3",
      name: "A3",
      price: 9990,
      stock: 25,
      weightGrams: 120,
    });
    expect(newVariantSchema.parse(parsed)).toEqual(parsed);
    for (const price of ["0", "0,00", "100.000,01", "on lira"]) {
      expect(variantSchema.safeParse({ ...parsed, price }).success, price).toBe(
        false,
      );
    }
    expect(newVariantSchema.safeParse({ ...parsed, sku: "A B" }).success).toBe(
      false,
    );
    expect(variantSchema.safeParse({ ...parsed, stock: "-1" }).success).toBe(
      false,
    );
  });

  it("ürün formu: açıklama boş olamaz, eser alanı adres de kabul eder", () => {
    const base = { name: "Poster", description: "A3", category: "POSTER" };
    expect(productSchema.parse({ ...base, work: "/eser/kara-kule" }).work).toBe(
      "kara-kule",
    );
    expect(productSchema.parse({ ...base, work: "" }).work).toBe("");
    expect(
      productSchema.safeParse({ ...base, description: "  ", work: "" }).success,
    ).toBe(false);
    expect(
      productSchema.safeParse({ ...base, work: "kara kule!" }).success,
    ).toBe(false);
  });
});
