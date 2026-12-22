import { OrderStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { basketLines } from "@/lib/payments/basket";
import {
  initializeCheckout,
  retrieveCheckout,
  type IyzicoConfig,
} from "@/lib/payments/iyzico";
import tr from "@/messages/tr.json";
import { applyPayment, releaseOrder, type PlacedOrder } from "@/server/orders";

// iyzico ile sipariş arasındaki katman. Ödeme sonucu yalnızca iyzico'ya
// sorularak öğrenilir; dönüş ve bildirim istekleri yalnızca "şimdi sor" der.

export const PAYMENT_CALLBACK_PATH = "/api/odeme/iyzico/donus";

/**
 * Kimlik numarası toplanmıyor; iyzico alanı zorunlu tutar. Fatura (Blok F)
 * için gerçek numara istenecekse buradan değişir.
 */
export const UNKNOWN_IDENTITY = "11111111111";

export function config(): IyzicoConfig | null {
  return env.IYZICO_API_KEY && env.IYZICO_SECRET_KEY
    ? {
        baseUrl: env.IYZICO_BASE_URL,
        apiKey: env.IYZICO_API_KEY,
        secretKey: env.IYZICO_SECRET_KEY,
      }
    : null;
}

export const paymentsEnabled = () => config() !== null;

export function splitName(fullName: string): { name: string; surname: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2)
    return { name: parts[0] ?? "-", surname: parts[0] ?? "-" };
  return { name: parts.slice(0, -1).join(" "), surname: parts.at(-1)! };
}

/** Ödeme formunu açar; olmazsa siparişi hemen iptal eder (stok geri döner). */
export async function startPayment(
  order: PlacedOrder,
  buyer: { userId: string; ip: string },
): Promise<{ url: string } | null> {
  const iyzico = config();
  if (!iyzico) {
    await releaseOrder(order.id, "Ödeme kapalı");
    return null;
  }
  const { address } = order;
  const t = tr.checkout.provider;
  const lines = basketLines(
    order.items.map((item, index) => ({
      id: item.variantId ?? `${order.id}-${index}`,
      name: `${item.productName} (${item.variantName}) x${item.quantity}`.slice(
        0,
        120,
      ),
      category: t.category,
      totalKurus: item.unitPriceKurus * item.quantity,
    })),
    {
      id: "kargo",
      name: t.shipping,
      category: t.shipping,
      kurus: order.shippingKurus,
    },
    order.discountKurus,
  );
  const fullAddress = `${address.line}, ${address.district}`;
  try {
    const result = await initializeCheckout(iyzico, {
      conversationId: order.id,
      basketId: order.id,
      priceKurus: order.totalKurus,
      callbackUrl: new URL(PAYMENT_CALLBACK_PATH, env.AUTH_URL).toString(),
      buyer: {
        id: buyer.userId,
        ...splitName(address.fullName),
        email: order.contactEmail,
        gsmNumber: `+9${address.phone}`,
        identityNumber: UNKNOWN_IDENTITY,
        ip: buyer.ip,
        address: fullAddress,
        city: address.city,
      },
      address: {
        contactName: address.fullName,
        city: address.city,
        address: fullAddress,
        zipCode: address.postalCode ?? undefined,
      },
      items: lines,
    });
    if (!result.ok) {
      log.error("payment.initialize_failed", {
        orderId: order.id,
        reason: result.reason,
      });
      await releaseOrder(order.id, "Ödeme başlatılamadı");
      return null;
    }
    await db.order.updateMany({
      where: { id: order.id, status: OrderStatus.PENDING },
      data: { paymentToken: result.token },
    });
    return { url: result.paymentPageUrl };
  } catch (error) {
    log.error("payment.initialize_failed", { orderId: order.id, error });
    await releaseOrder(order.id, "Ödeme başlatılamadı");
    return null;
  }
}

/** Dönüş ve bildirimde: sonucu iyzico'ya sorar, siparişe işler. */
export async function confirmPayment(
  token: string,
): Promise<{ orderId: string } | null> {
  const iyzico = config();
  const order = await db.order.findUnique({
    where: { paymentToken: token },
    select: { id: true, status: true },
  });
  if (!iyzico || !order) return null;
  // Ödenmiş ya da ilerlemiş sipariş yeniden sorulmaz.
  if (
    order.status !== OrderStatus.PENDING &&
    order.status !== OrderStatus.CANCELLED
  ) {
    return { orderId: order.id };
  }
  const outcome = await retrieveCheckout(iyzico, token, order.id);
  // İptal edilmiş siparişte yalnızca sonradan gelen başarılı ödeme önemlidir.
  if (order.status === OrderStatus.CANCELLED && outcome.kind !== "paid") {
    return { orderId: order.id };
  }
  await applyPayment(order.id, outcome);
  return { orderId: order.id };
}

/**
 * Süresi dolan ödenmemiş siparişler: önce sonuç sorulur (dönüş kaçmış
 * olabilir), hâlâ ödenmemişse iptal edilir.
 */
export async function expirePendingOrders(now: Date): Promise<number> {
  const due = await db.order.findMany({
    where: { status: OrderStatus.PENDING, expiresAt: { lt: now } },
    select: { id: true, paymentToken: true },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });
  let cancelled = 0;
  for (const order of due) {
    if (order.paymentToken) await confirmPayment(order.paymentToken);
    if (await releaseOrder(order.id, "Ödeme süresi doldu")) cancelled += 1;
  }
  return cancelled;
}
