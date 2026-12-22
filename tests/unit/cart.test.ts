import { describe, expect, it } from "vitest";
import { couponProblem, type CouponState } from "@/lib/coupon";
import { SHIPPING, shippingKurus, untilFreeShipping } from "@/lib/shipping";
import { addressSchema, normalizePhone } from "@/lib/validators/address";
import {
  addToCartSchema,
  couponCodeSchema,
  quoteSchema,
} from "@/lib/validators/cart";

describe("kargo ücreti", () => {
  it("ilk kilogram sabit, her ek kilogram ücretli", () => {
    expect(shippingKurus(10000, 0)).toBe(SHIPPING.baseKurus);
    expect(shippingKurus(10000, 1000)).toBe(SHIPPING.baseKurus);
    expect(shippingKurus(10000, 1001)).toBe(
      SHIPPING.baseKurus + SHIPPING.perExtraKgKurus,
    );
    expect(shippingKurus(10000, 3500)).toBe(
      SHIPPING.baseKurus + 3 * SHIPPING.perExtraKgKurus,
    );
  });

  it("eşik ve üstünde ücretsiz, boş sepette yok", () => {
    expect(shippingKurus(SHIPPING.freeOverKurus, 9000)).toBe(0);
    expect(shippingKurus(SHIPPING.freeOverKurus - 1, 0)).toBe(
      SHIPPING.baseKurus,
    );
    expect(shippingKurus(0, 0)).toBe(0);
    expect(untilFreeShipping(SHIPPING.freeOverKurus - 100)).toBe(100);
    expect(untilFreeShipping(SHIPPING.freeOverKurus + 1)).toBe(0);
  });
});

describe("kupon kuralı", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  const base: CouponState = {
    type: "PERCENT",
    value: 10,
    minSubtotalKurus: 10000,
    maxUses: 5,
    usedCount: 0,
    perUserLimit: 1,
    startsAt: new Date("2026-12-01T00:00:00Z"),
    endsAt: new Date("2027-01-01T00:00:00Z"),
    active: true,
  };
  const check = (
    coupon: Partial<CouponState>,
    subtotalKurus = 20000,
    userUses = 0,
  ) => couponProblem({ ...base, ...coupon }, { now, subtotalKurus, userUses });

  it("geçerli kupona sorun yok", () => {
    expect(check({})).toBeNull();
    expect(check({ endsAt: null, maxUses: null })).toBeNull();
  });

  it("süre, sınır ve tutar denetlenir", () => {
    expect(check({ active: false })).toBe("INACTIVE");
    expect(check({ startsAt: new Date("2026-12-24T00:00:00Z") })).toBe(
      "NOT_STARTED",
    );
    expect(check({ endsAt: now })).toBe("EXPIRED");
    expect(check({ usedCount: 5 })).toBe("USED_UP");
    expect(check({}, 20000, 1)).toBe("USER_LIMIT");
    expect(check({}, 9999)).toBe("MIN_SUBTOTAL");
  });
});

describe("sepet doğrulaması", () => {
  const id = "0194a3e0-0000-7000-8000-000000000001";

  it("adet 1-99, misafirin mevcut adedi isteğe bağlı", () => {
    expect(addToCartSchema.parse({ variantId: id, quantity: "2" })).toEqual({
      variantId: id,
      quantity: 2,
      current: 0,
    });
    expect(
      addToCartSchema.safeParse({ variantId: id, quantity: 0 }).success,
    ).toBe(false);
    expect(
      addToCartSchema.safeParse({ variantId: id, quantity: 100 }).success,
    ).toBe(false);
  });

  it("kupon kodu büyük harfe çevrilir, biçimsiz kod reddedilir", () => {
    expect(couponCodeSchema.parse(" yilbasi-10 ")).toBe("YILBASI-10");
    expect(couponCodeSchema.safeParse("a b").success).toBe(false);
    expect(couponCodeSchema.safeParse("ab").success).toBe(false);
  });

  it("sepette en fazla 30 satır", () => {
    const lines = Array.from({ length: 31 }, () => ({
      variantId: id,
      quantity: 1,
    }));
    expect(quoteSchema.safeParse({ lines }).success).toBe(false);
  });
});

describe("adres doğrulaması", () => {
  it("telefon tek biçimde saklanır", () => {
    expect(normalizePhone("0532 123 45 67")).toBe("05321234567");
    expect(normalizePhone("+90 (532) 123-45-67")).toBe("05321234567");
    expect(normalizePhone("5321234567")).toBe("05321234567");
    expect(normalizePhone("0212 555 00 11")).toBe("02125550011");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("0632 123 45 67")).toBeNull();
  });

  const form = {
    label: "Ev",
    fullName: "Ada Yılmaz",
    phone: "0532 123 45 67",
    city: "İzmir",
    district: "Bornova",
    line: "Kazımdirik Mah. 1. Sok. No: 3 D: 4",
    postalCode: "",
  };

  it("istemcide ve sunucuda aynı sonucu verir", () => {
    const once = addressSchema.parse({ ...form, isDefault: "on" });
    expect(once).toMatchObject({
      phone: "05321234567",
      postalCode: undefined,
      isDefault: true,
    });
    expect(addressSchema.parse(once)).toEqual(once);
    expect(addressSchema.parse(form).isDefault).toBe(false);
  });

  it("eksik ya da biçimsiz alan Türkçe hata verir", () => {
    const result = addressSchema.safeParse({
      ...form,
      phone: "12",
      postalCode: "35",
      line: "  ",
    });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((issue) => issue.path[0]);
    expect(paths).toEqual(
      expect.arrayContaining(["phone", "postalCode", "line"]),
    );
  });
});
