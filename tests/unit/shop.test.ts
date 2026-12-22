import { describe, expect, it } from "vitest";
import { OrderStatus } from "@/generated/prisma/enums";
import { couponDiscount, formatKurus, orderAmounts } from "@/lib/money";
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
