import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

// iyzico istemcisi (barındırılan ödeme formu, "Checkout Form"). Kart bilgisi
// hiçbir zaman sunucumuza gelmez: okur iyzico'nun sayfasında öder, biz yalnızca
// sonucu iyzico'ya sorarız. Kurallar: docs.iyzico.com, HMACSHA256 Auth,
// Response Signature Validation, Webhook.

export type IyzicoConfig = {
  baseUrl: string;
  apiKey: string;
  secretKey: string;
};

const hmacHex = (secretKey: string, data: string) =>
  createHmac("sha256", secretKey).update(data, "utf8").digest("hex");

/** Kuruştan iyzico tutarına: 15000 → "150.0", 14990 → "149.9", 1 → "0.01". */
export function toPrice(kurus: number): string {
  if (!Number.isSafeInteger(kurus) || kurus < 0) {
    throw new Error("Geçersiz tutar");
  }
  const lira = Math.trunc(kurus / 100);
  const rest = (kurus % 100).toString().padStart(2, "0").replace(/0+$/, "");
  return `${lira}.${rest || "0"}`;
}

/**
 * İmzadaki tutar: ondalıktaki sondaki sıfırlar atılır ("50.00" → "50",
 * "10.50" → "10.5"). iyzico'nun gönderdiği metin ya da sayı olabilir.
 */
export function signaturePrice(value: string | number): string {
  const text = String(value);
  if (!text.includes(".")) return text;
  return text.replace(/0+$/, "").replace(/\.$/, "");
}

/** iyzico tutarından kuruşa; kayan nokta hesabı yapılmaz. */
export function priceToKurus(value: string | number): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) return null;
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > 2) return null;
  return Number(match[1]) * 100 + Number(fraction.padEnd(2, "0"));
}

export function authorization(
  { apiKey, secretKey }: IyzicoConfig,
  path: string,
  body: string,
  randomKey: string,
): string {
  const signature = hmacHex(secretKey, randomKey + path + body);
  const value = `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`;
  return `IYZWSv2 ${Buffer.from(value, "utf8").toString("base64")}`;
}

function sameHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b.toLowerCase(), "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Yanıt imzası: alanlar ":" ile birleşir, HMAC-SHA256, küçük harf hex. */
export function responseSignature(secretKey: string, fields: string[]): string {
  return hmacHex(secretKey, fields.join(":"));
}

/** Bildirim (webhook) imzası, barındırılan form biçimi: ayraçsız birleşir. */
export function webhookSignature(
  secretKey: string,
  body: {
    iyziEventType: string;
    iyziPaymentId: string | number;
    token: string;
    paymentConversationId: string;
    status: string;
  },
): string {
  return hmacHex(
    secretKey,
    secretKey +
      body.iyziEventType +
      String(body.iyziPaymentId) +
      body.token +
      body.paymentConversationId +
      body.status,
  );
}

export const verifyHex = (expected: string, given: string | null | undefined) =>
  typeof given === "string" && sameHex(expected, given);

async function post<T extends z.ZodType>(
  config: IyzicoConfig,
  path: string,
  payload: object,
  schema: T,
): Promise<z.output<T>> {
  const body = JSON.stringify(payload);
  const randomKey = `${Date.now()}${randomBytes(8).toString("hex")}`;
  const response = await fetch(new URL(path, config.baseUrl), {
    method: "POST",
    headers: {
      authorization: authorization(config, path, body, randomKey),
      "x-iyzi-rnd": randomKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const json: unknown = await response.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`iyzico yanıtı okunamadı (${response.status})`);
  }
  return parsed.data;
}

const failureSchema = z.object({
  status: z.literal("failure"),
  errorCode: z.string().optional(),
  errorMessage: z.string().optional(),
});

const initializeSchema = z.union([
  z.object({
    status: z.literal("success"),
    conversationId: z.string(),
    token: z.string().min(1).max(100),
    paymentPageUrl: z.url(),
    tokenExpireTime: z.number().optional(),
    signature: z.string().optional(),
  }),
  failureSchema,
]);

const amount = z.union([z.string(), z.number()]);

const retrieveSchema = z.union([
  z.object({
    status: z.literal("success"),
    conversationId: z.string().optional(),
    token: z.string(),
    paymentStatus: z.string().optional(),
    paymentId: z.union([z.string(), z.number()]).optional(),
    price: amount.optional(),
    paidPrice: amount.optional(),
    currency: z.string().optional(),
    basketId: z.string().optional(),
    fraudStatus: z.number().optional(),
    signature: z.string().optional(),
    itemTransactions: z
      .array(
        z.object({
          itemId: z.string(),
          paymentTransactionId: z.union([z.string(), z.number()]),
          paidPrice: amount,
        }),
      )
      .optional(),
  }),
  failureSchema,
]);

/** Sepet satırının ödemedeki karşılığı; iade satır satır yapılır. */
export type PaymentItem = {
  itemId: string;
  transactionId: string;
  paidKurus: number;
  refundedKurus: number;
};

export type CheckoutRequest = {
  conversationId: string;
  basketId: string;
  priceKurus: number;
  callbackUrl: string;
  buyer: {
    id: string;
    name: string;
    surname: string;
    email: string;
    gsmNumber: string;
    identityNumber: string;
    ip: string;
    address: string;
    city: string;
  };
  address: {
    contactName: string;
    city: string;
    address: string;
    zipCode?: string;
  };
  items: {
    id: string;
    name: string;
    category: string;
    priceKurus: number;
    /** Jeton gibi dijital ürün: kargo adresi gönderilmez. */
    virtual?: boolean;
  }[];
};

export type InitializeResult =
  | { ok: true; token: string; paymentPageUrl: string }
  | { ok: false; reason: string };

export async function initializeCheckout(
  config: IyzicoConfig,
  request: CheckoutRequest,
): Promise<InitializeResult> {
  const price = toPrice(request.priceKurus);
  const address = {
    contactName: request.address.contactName,
    city: request.address.city,
    country: "Turkey",
    address: request.address.address,
    ...(request.address.zipCode ? { zipCode: request.address.zipCode } : {}),
  };
  const result = await post(
    config,
    "/payment/iyzipos/checkoutform/initialize/auth/ecom",
    {
      locale: "tr",
      conversationId: request.conversationId,
      price,
      paidPrice: price,
      currency: "TRY",
      basketId: request.basketId,
      paymentGroup: "PRODUCT",
      callbackUrl: request.callbackUrl,
      enabledInstallments: [1],
      buyer: {
        id: request.buyer.id,
        name: request.buyer.name,
        surname: request.buyer.surname,
        identityNumber: request.buyer.identityNumber,
        email: request.buyer.email,
        gsmNumber: request.buyer.gsmNumber,
        registrationAddress: request.buyer.address,
        city: request.buyer.city,
        country: "Turkey",
        ip: request.buyer.ip,
      },
      // Yalnızca fiziksel ürün varsa kargo adresi gerekir.
      ...(request.items.some((item) => !item.virtual)
        ? { shippingAddress: address }
        : {}),
      billingAddress: address,
      basketItems: request.items.map((item) => ({
        id: item.id,
        name: item.name,
        category1: item.category,
        itemType: item.virtual ? "VIRTUAL" : "PHYSICAL",
        price: toPrice(item.priceKurus),
      })),
    },
    initializeSchema,
  );
  if (result.status === "failure") {
    return { ok: false, reason: result.errorCode ?? "UNKNOWN" };
  }
  if (result.conversationId !== request.conversationId) {
    return { ok: false, reason: "CONVERSATION_MISMATCH" };
  }
  if (
    result.signature !== undefined &&
    !verifyHex(
      responseSignature(config.secretKey, [
        result.conversationId,
        result.token,
      ]),
      result.signature,
    )
  ) {
    return { ok: false, reason: "BAD_SIGNATURE" };
  }
  return {
    ok: true,
    token: result.token,
    paymentPageUrl: result.paymentPageUrl,
  };
}

export type PaymentResult =
  | {
      kind: "paid";
      paymentId: string;
      paidKurus: number;
      basketId: string;
      conversationId: string;
      inReview: boolean;
      items: PaymentItem[];
    }
  | { kind: "failed"; reason: string }
  /** Sonuç doğrulanamadı (ağ, imza): sipariş olduğu gibi kalır. */
  | { kind: "unknown"; reason: string };

/** Ödemenin sonucunu iyzico'ya sorar ve yanıt imzasını doğrular. */
export async function retrieveCheckout(
  config: IyzicoConfig,
  token: string,
  conversationId: string,
): Promise<PaymentResult> {
  let result: z.output<typeof retrieveSchema>;
  try {
    result = await post(
      config,
      "/payment/iyzipos/checkoutform/auth/ecom/detail",
      { locale: "tr", conversationId, token },
      retrieveSchema,
    );
  } catch (error) {
    return { kind: "unknown", reason: String(error) };
  }
  if (result.status === "failure") {
    return { kind: "failed", reason: result.errorCode ?? "UNKNOWN" };
  }
  const {
    paymentStatus = "",
    paymentId,
    currency = "",
    basketId = "",
    paidPrice,
    price,
  } = result;
  const expected = responseSignature(config.secretKey, [
    paymentStatus,
    paymentId === undefined ? "" : String(paymentId),
    currency,
    basketId,
    result.conversationId ?? "",
    paidPrice === undefined ? "" : signaturePrice(paidPrice),
    price === undefined ? "" : signaturePrice(price),
    result.token,
  ]);
  if (!verifyHex(expected, result.signature)) {
    return { kind: "unknown", reason: "BAD_SIGNATURE" };
  }
  if (paymentStatus !== "SUCCESS" || paymentId === undefined) {
    return { kind: "failed", reason: paymentStatus || "NO_STATUS" };
  }
  if (result.fraudStatus === -1) return { kind: "failed", reason: "FRAUD" };
  const paidKurus = paidPrice === undefined ? null : priceToKurus(paidPrice);
  if (paidKurus === null || currency !== "TRY") {
    return { kind: "unknown", reason: "BAD_AMOUNT" };
  }
  const items: PaymentItem[] = [];
  for (const item of result.itemTransactions ?? []) {
    const itemPaid = priceToKurus(item.paidPrice);
    if (itemPaid === null) return { kind: "unknown", reason: "BAD_AMOUNT" };
    items.push({
      itemId: item.itemId,
      transactionId: String(item.paymentTransactionId),
      paidKurus: itemPaid,
      refundedKurus: 0,
    });
  }
  // Satırların toplamı ödenen tutarı tutmalı; tutmazsa iade hesaplanamaz.
  if (items.reduce((sum, item) => sum + item.paidKurus, 0) !== paidKurus) {
    return { kind: "unknown", reason: "BAD_ITEMS" };
  }
  return {
    kind: "paid",
    paymentId: String(paymentId),
    paidKurus,
    basketId,
    conversationId: result.conversationId ?? "",
    inReview: result.fraudStatus === 0,
    items,
  };
}

const refundSchema = z.union([
  z.object({
    status: z.literal("success"),
    conversationId: z.string().optional(),
    paymentTransactionId: z.union([z.string(), z.number()]).optional(),
    price: amount.optional(),
    currency: z.string().optional(),
  }),
  failureSchema,
]);

export type RefundResult =
  { kind: "refunded" } | { kind: "failed"; reason: string };

/**
 * Bir sepet satırını (kısmen ya da tamamen) iade eder: POST /payment/refund.
 * Yanıtın işlem numarası, tutarı ve para birimi istekle aynı olmalı.
 */
export async function refundItem(
  config: IyzicoConfig,
  input: {
    conversationId: string;
    transactionId: string;
    kurus: number;
    ip: string;
  },
): Promise<RefundResult> {
  let result: z.output<typeof refundSchema>;
  try {
    result = await post(
      config,
      "/payment/refund",
      {
        locale: "tr",
        conversationId: input.conversationId,
        paymentTransactionId: input.transactionId,
        price: toPrice(input.kurus),
        currency: "TRY",
        ip: input.ip,
      },
      refundSchema,
    );
  } catch (error) {
    return { kind: "failed", reason: String(error) };
  }
  if (result.status === "failure") {
    return { kind: "failed", reason: result.errorCode ?? "UNKNOWN" };
  }
  const price = result.price === undefined ? null : priceToKurus(result.price);
  if (
    String(result.paymentTransactionId ?? "") !== input.transactionId ||
    price !== input.kurus ||
    (result.currency ?? "TRY") !== "TRY"
  ) {
    return { kind: "failed", reason: "MISMATCH" };
  }
  return { kind: "refunded" };
}
