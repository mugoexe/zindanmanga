import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { basketLines } from "@/lib/payments/basket";
import {
  authorization,
  priceToKurus,
  refundItem,
  responseSignature,
  signaturePrice,
  toPrice,
  verifyHex,
  webhookSignature,
} from "@/lib/payments/iyzico";

describe("iyzico tutar biçimi", () => {
  it("kuruştan tutara ve geri", () => {
    expect(toPrice(15000)).toBe("150.0");
    expect(toPrice(14990)).toBe("149.9");
    expect(toPrice(14999)).toBe("149.99");
    expect(toPrice(1)).toBe("0.01");
    expect(toPrice(0)).toBe("0.0");
    expect(() => toPrice(1.5)).toThrow();
    expect(priceToKurus("149.9")).toBe(14990);
    expect(priceToKurus("149.90")).toBe(14990);
    expect(priceToKurus(150)).toBe(15000);
    expect(priceToKurus("1.234")).toBeNull();
    expect(priceToKurus("-1")).toBeNull();
  });

  it("imzada ondalıktaki sondaki sıfırlar atılır", () => {
    expect(signaturePrice("50.00")).toBe("50");
    expect(signaturePrice("10.0")).toBe("10");
    expect(signaturePrice("10.50")).toBe("10.5");
    expect(signaturePrice("10.510")).toBe("10.51");
    expect(signaturePrice(10.5)).toBe("10.5");
    expect(signaturePrice("100")).toBe("100");
  });
});

describe("iyzico imzaları", () => {
  const hmac = (key: string, data: string) =>
    createHmac("sha256", key).update(data).digest("hex");

  it("istek başlığı IYZWSv2 biçiminde", () => {
    const header = authorization(
      { baseUrl: "", apiKey: "api", secretKey: "gizli" },
      "/payment/test",
      '{"a":1}',
      "rnd",
    );
    expect(header.startsWith("IYZWSv2 ")).toBe(true);
    const decoded = Buffer.from(header.slice(8), "base64").toString();
    expect(decoded).toBe(
      `apiKey:api&randomKey:rnd&signature:${hmac("gizli", 'rnd/payment/test{"a":1}')}`,
    );
  });

  it("yanıt imzası iki nokta ile, bildirim imzası ayraçsız", () => {
    expect(responseSignature("k", ["a", "b"])).toBe(hmac("k", "a:b"));
    expect(
      webhookSignature("k", {
        iyziEventType: "CHECKOUT_FORM_AUTH",
        iyziPaymentId: 12,
        token: "t",
        paymentConversationId: "c",
        status: "SUCCESS",
      }),
    ).toBe(hmac("k", "kCHECKOUT_FORM_AUTH12tcSUCCESS"));
  });

  it("imza karşılaştırması büyük harfe ve boşa dayanıklı", () => {
    const value = hmac("k", "x");
    expect(verifyHex(value, value.toUpperCase())).toBe(true);
    expect(verifyHex(value, null)).toBe(false);
    expect(verifyHex(value, value.slice(1))).toBe(false);
  });
});

describe("iyzico sepet kalemleri", () => {
  const item = (id: string, totalKurus: number) => ({
    id,
    name: id,
    category: "Ürün",
    totalKurus,
  });
  const shipping = (kurus: number) => ({
    id: "kargo",
    name: "Kargo",
    category: "Kargo",
    kurus,
  });
  const sum = (lines: { priceKurus: number }[]) =>
    lines.reduce((total, line) => total + line.priceKurus, 0);

  it("indirim oranla dağılır, toplam ödenecek tutara eşit", () => {
    const lines = basketLines(
      [item("a", 10000), item("b", 3333), item("c", 1)],
      shipping(4990),
      1000,
    );
    expect(sum(lines)).toBe(10000 + 3333 + 1 + 4990 - 1000);
    expect(lines.at(-1)).toMatchObject({ id: "kargo", priceKurus: 4990 });
    expect(lines.every((line) => line.priceKurus > 0)).toBe(true);
  });

  it("ücretsiz kargo ve sıfıra inen kalem gönderilmez", () => {
    const lines = basketLines(
      [item("a", 100), item("b", 100)],
      shipping(0),
      100,
    );
    expect(sum(lines)).toBe(100);
    expect(lines.some((line) => line.id === "kargo")).toBe(false);
    expect(lines.every((line) => line.priceKurus > 0)).toBe(true);
  });
});

describe("iyzico iadesi", () => {
  const config = {
    baseUrl: "http://iyzico.test",
    apiKey: "api",
    secretKey: "gizli",
  };
  const input = {
    conversationId: "k-1",
    transactionId: "123",
    kurus: 14990,
    ip: "10.0.0.1",
  };
  const answer = (body: object) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(body)),
    );
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("istenen satır ve tutar döndüyse iade edilmiş sayılır", async () => {
    answer({
      status: "success",
      paymentTransactionId: "123",
      price: 149.9,
      currency: "TRY",
    });
    expect(await refundItem(config, input)).toEqual({ kind: "refunded" });
  });

  it("başka satır, eksik tutar veya başka para birimi başarı sayılmaz", async () => {
    for (const body of [
      { paymentTransactionId: "999", price: 149.9 },
      { paymentTransactionId: "123", price: 100 },
      { paymentTransactionId: "123", price: 149.9, currency: "USD" },
      { paymentTransactionId: "123" },
    ]) {
      answer({ status: "success", ...body });
      expect(await refundItem(config, input)).toEqual({
        kind: "failed",
        reason: "MISMATCH",
      });
    }
  });

  it("iyzico'nun reddi ve ağ hatası başarısızdır", async () => {
    answer({ status: "failure", errorCode: "5093" });
    expect(await refundItem(config, input)).toEqual({
      kind: "failed",
      reason: "5093",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ağ yok");
      }),
    );
    expect((await refundItem(config, input)).kind).toBe("failed");
  });
});
