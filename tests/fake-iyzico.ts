import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  authorization,
  priceToKurus,
  responseSignature,
  signaturePrice,
  toPrice,
} from "@/lib/payments/iyzico";

// Testlerin sahte iyzico'su. Gerçek sağlayıcının kurallarını taklit eder:
// istek imzası, sepet toplamı, imzalı yanıt ve barındırılan ödeme sayfası.

export const FAKE_KEYS = { apiKey: "sahte-api", secretKey: "sahte-gizli" };

type Session = {
  conversationId: string;
  basketId: string;
  price: string;
  callbackUrl: string;
  status: "INIT" | "SUCCESS" | "FAILURE";
  paymentId: string;
  /** Sepet satırları: işlem numarası, ödenen ve iade edilen (kuruş). */
  items: {
    itemId: string;
    transactionId: string;
    paid: number;
    refunded: number;
  }[];
};

export class FakeIyzico {
  readonly sessions = new Map<string, Session>();
  /** Bir sonraki başlatma isteği başarısız olsun. */
  failNextInitialize = false;
  /** Bu kadar iade isteğinden sonrakiler başarısız olsun (yarıda kalan iade). */
  refundsBeforeFailure = Number.POSITIVE_INFINITY;
  readonly refunds: { transactionId: string; kurus: number }[] = [];
  /**
   * Sorgu yanıtını doğru imzayla ama değiştirilmiş alanlarla döndürür:
   * sunucunun imzaya güvenip içeriği ayrıca denetlediği sınanır.
   */
  readonly tampered = new Map<
    string,
    { paidKurus?: number; currency?: string; basketId?: string }
  >();

  constructor(readonly baseUrl: string) {}

  pay(token: string, status: "SUCCESS" | "FAILURE" = "SUCCESS"): void {
    const session = this.sessions.get(token);
    if (!session) throw new Error("Bilinmeyen token");
    session.status = status;
  }

  async handle(
    method: string,
    path: string,
    headers: Record<string, string | undefined>,
    body: string,
  ): Promise<{ status: number; type: string; body: string }> {
    const json = (status: number, value: object) => ({
      status,
      type: "application/json",
      body: JSON.stringify(value),
    });
    if (method === "POST" && path.startsWith("/payment/")) {
      const random = headers["x-iyzi-rnd"] ?? "";
      const expected = authorization(
        { baseUrl: this.baseUrl, ...FAKE_KEYS },
        path,
        body,
        random,
      );
      if (headers.authorization !== expected) {
        return json(401, { status: "failure", errorCode: "1000" });
      }
    }
    const data =
      method === "POST" && path.startsWith("/payment/") && body
        ? JSON.parse(body)
        : {};

    if (path === "/payment/iyzipos/checkoutform/initialize/auth/ecom") {
      if (this.failNextInitialize) {
        this.failNextInitialize = false;
        return json(200, { status: "failure", errorCode: "5000" });
      }
      const items = data.basketItems as {
        id: string;
        price: string;
        itemType: string;
      }[];
      const sum = items.reduce(
        (total, item) => total + priceToKurus(item.price)!,
        0,
      );
      if (
        sum !== priceToKurus(data.price) ||
        items.some((item) => priceToKurus(item.price)! <= 0) ||
        !data.buyer?.identityNumber ||
        !data.billingAddress?.address ||
        // Fiziksel ürün varsa kargo adresi zorunlu.
        (items.some((item) => item.itemType === "PHYSICAL") &&
          !data.shippingAddress?.address) ||
        !/^\+905\d{9}$|^\+90[2-4]\d{9}$/.test(data.buyer?.gsmNumber ?? "")
      ) {
        return json(200, { status: "failure", errorCode: "5020" });
      }
      const token = randomUUID();
      this.sessions.set(token, {
        conversationId: data.conversationId,
        basketId: data.basketId,
        price: data.price,
        callbackUrl: data.callbackUrl,
        status: "INIT",
        paymentId: String(Math.floor(Math.random() * 1e8)),
        items: items.map((item) => ({
          itemId: item.id,
          transactionId: String(Math.floor(Math.random() * 1e9)),
          paid: priceToKurus(item.price)!,
          refunded: 0,
        })),
      });
      return json(200, {
        status: "success",
        conversationId: data.conversationId,
        token,
        paymentPageUrl: `${this.baseUrl}/odeme-sayfasi/${token}`,
        tokenExpireTime: 1800,
        signature: responseSignature(FAKE_KEYS.secretKey, [
          data.conversationId,
          token,
        ]),
      });
    }

    if (path === "/payment/iyzipos/checkoutform/auth/ecom/detail") {
      const session = this.sessions.get(data.token);
      if (!session) return json(200, { status: "failure", errorCode: "5001" });
      const paymentStatus =
        session.status === "SUCCESS" ? "SUCCESS" : "FAILURE";
      // iyzico tutarı sayı olarak, sondaki sıfırlarla döner.
      const price = (priceToKurus(session.price)! / 100).toFixed(2);
      const tamper = this.tampered.get(data.token) ?? {};
      const paidKurus = tamper.paidKurus ?? priceToKurus(session.price)!;
      const paidPrice = (paidKurus / 100).toFixed(2);
      const currency = tamper.currency ?? "TRY";
      const basketId = tamper.basketId ?? session.basketId;
      // Satırlar ödenen tutarla tutarlı kalır (fark ilk satıra yazılır).
      const shift = paidKurus - priceToKurus(session.price)!;
      const items = session.items.map((item, index) => ({
        itemId: item.itemId,
        paymentTransactionId: item.transactionId,
        paidPrice: ((item.paid + (index === 0 ? shift : 0)) / 100).toFixed(2),
      }));
      const paymentId =
        session.status === "SUCCESS" ? session.paymentId : undefined;
      return json(200, {
        status: "success",
        conversationId: session.conversationId,
        token: data.token,
        paymentStatus,
        paymentId,
        price,
        paidPrice,
        currency,
        basketId,
        fraudStatus: 1,
        itemTransactions: items,
        signature: responseSignature(FAKE_KEYS.secretKey, [
          paymentStatus,
          paymentId ?? "",
          currency,
          basketId,
          session.conversationId,
          signaturePrice(paidPrice),
          signaturePrice(price),
          data.token,
        ]),
      });
    }

    if (path === "/payment/refund") {
      const item = [...this.sessions.values()]
        .filter((candidate) => candidate.status === "SUCCESS")
        .flatMap((candidate) => candidate.items)
        .find(
          (candidate) => candidate.transactionId === data.paymentTransactionId,
        );
      const kurus = priceToKurus(data.price) ?? 0;
      if (
        !item ||
        kurus <= 0 ||
        item.refunded + kurus > item.paid ||
        this.refunds.length >= this.refundsBeforeFailure
      ) {
        return json(200, { status: "failure", errorCode: "5093" });
      }
      item.refunded += kurus;
      this.refunds.push({ transactionId: item.transactionId, kurus });
      return json(200, {
        status: "success",
        conversationId: data.conversationId,
        paymentTransactionId: item.transactionId,
        price: kurus / 100,
        currency: "TRY",
      });
    }

    const page = /^\/odeme-sayfasi\/([0-9a-f-]{36})$/.exec(path);
    const session = page ? this.sessions.get(page[1]!) : undefined;
    if (page && session && method === "GET") {
      const amount = toPrice(priceToKurus(session.price)!);
      return {
        status: 200,
        type: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="tr"><title>Sahte iyzico</title>
<main><h1>Sahte iyzico ödeme sayfası</h1><p>Tutar: ${amount} TL</p>
<form method="post"><button name="karar" value="ode">Öde</button>
<button name="karar" value="vazgec">Vazgeç</button></form></main></html>`,
      };
    }
    if (page && session && method === "POST") {
      this.pay(page[1]!, body.includes("karar=ode") ? "SUCCESS" : "FAILURE");
      // iyzico tarayıcıyı token ile dönüş adresine gönderir.
      return {
        status: 200,
        type: "text/html; charset=utf-8",
        body: `<!doctype html><html><body><form id="f" method="post" action="${session.callbackUrl}">
<input type="hidden" name="token" value="${page[1]}"></form>
<script>document.getElementById("f").submit()</script></body></html>`,
      };
    }
    return json(404, { status: "failure" });
  }

  /** Global fetch yerine (veritabanı testleri). */
  fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = Object.fromEntries(
      new Headers(init?.headers).entries(),
    ) as Record<string, string>;
    const result = await this.handle(
      init?.method ?? "GET",
      url.pathname,
      headers,
      typeof init?.body === "string" ? init.body : "",
    );
    return new Response(result.body, {
      status: result.status,
      headers: { "content-type": result.type },
    });
  };

  /** Gerçek HTTP sunucusu (uçtan uca testler). */
  listen(port: number): Promise<Server> {
    const server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        const headers = Object.fromEntries(
          Object.entries(request.headers).map(([key, value]) => [
            key,
            Array.isArray(value) ? value[0] : value,
          ]),
        );
        void this.handle(
          request.method ?? "GET",
          new URL(request.url ?? "/", this.baseUrl).pathname,
          headers,
          body,
        ).then((result) => {
          response.writeHead(result.status, { "content-type": result.type });
          response.end(result.body);
        });
      });
    });
    return new Promise((resolve) => server.listen(port, () => resolve(server)));
  }
}
