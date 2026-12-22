import { z } from "zod";
import { OrderStatus, ReturnStatus } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { refundItem } from "@/lib/payments/iyzico";
import { mailOrder } from "@/server/order-mail";
import { config } from "@/server/payments";
import { failure, success, type ActionResult } from "@/server/result";

// Para iadesi: iyzico'da sepet satırı satır iade edilir (POST /payment/refund).
// Her başarılı satır hemen kaydedilir; yarıda kalan iade yeniden
// başlatıldığında yalnızca kalan satırlar gönderilir, hiçbiri iki kez gitmez.

/** İade edilebilen durumlar. İptal edilmiş sipariş: ödeme iptalden sonra geldiyse. */
export const REFUNDABLE: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
];

/** Kargoya çıkmamış siparişin ürünleri rafa döner. */
const RESTOCK: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
];

const LOCK_MS = 2 * 60_000;

const itemsSchema = z.array(
  z.object({
    itemId: z.string(),
    transactionId: z.string().min(1),
    paidKurus: z.number().int().nonnegative(),
    refundedKurus: z.number().int().nonnegative(),
  }),
);

export function canRefund(order: {
  status: OrderStatus;
  paymentRef: string | null;
  refundedKurus: number;
  totalKurus: number;
}): boolean {
  return (
    REFUNDABLE.includes(order.status) &&
    order.paymentRef !== null &&
    order.refundedKurus < order.totalKurus
  );
}

/**
 * Siparişin ödenen tutarının tamamını iade eder ve siparişi "İade edildi"
 * yapar. Açık iade talebi varsa o da kapanır. Okura e-posta gider.
 */
export async function refundOrder(
  actorId: string,
  orderId: string,
  ip: string,
): Promise<ActionResult> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      paymentRef: true,
      paymentItems: true,
      refundedKurus: true,
      totalKurus: true,
    },
  });
  if (!order) return failure(404, "NOT_FOUND");
  if (!canRefund(order)) return failure(409, "STATUS_CHANGED");
  const iyzico = config();
  if (!iyzico) return failure(503, "PAYMENT_UNAVAILABLE");
  const parsed = itemsSchema.safeParse(order.paymentItems);
  // Bu bloktan önce ödenen siparişte satır numaraları yok: iyzico panelinden.
  if (!parsed.success || parsed.data.length === 0) {
    return failure(409, "REFUND_MANUAL");
  }

  // İki yönetici aynı anda basarsa yalnızca biri iade gönderir.
  const now = new Date();
  const { count } = await db.order.updateMany({
    where: {
      id: orderId,
      status: order.status,
      OR: [
        { refundLockedAt: null },
        { refundLockedAt: { lt: new Date(now.getTime() - LOCK_MS) } },
      ],
    },
    data: { refundLockedAt: now },
  });
  if (count !== 1) return failure(409, "REFUND_IN_PROGRESS");

  const items = parsed.data;
  for (const item of items) {
    const remaining = item.paidKurus - item.refundedKurus;
    if (remaining <= 0) continue;
    const result = await refundItem(iyzico, {
      conversationId: orderId,
      transactionId: item.transactionId,
      kurus: remaining,
      ip,
    });
    if (result.kind === "failed") {
      await db.order.update({
        where: { id: orderId },
        data: { refundLockedAt: null },
      });
      log.error("refund.failed", { orderId, reason: result.reason });
      return failure(502, "REFUND_FAILED");
    }
    item.refundedKurus = item.paidKurus;
    await db.order.update({
      where: { id: orderId },
      data: {
        paymentItems: items,
        refundedKurus: { increment: remaining },
      },
    });
  }

  const from = order.status;
  await db.$transaction(async (tx) => {
    const done = await tx.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.REFUNDED,
        refundedAt: new Date(),
        refundLockedAt: null,
        // İptal tarihi yalnızca "İptal edildi" durumunda tutulur (Order_cancelled).
        cancelledAt: null,
      },
      select: {
        couponId: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });
    if (RESTOCK.includes(from)) {
      for (const { variantId, quantity } of done.items) {
        if (!variantId) continue;
        await tx.productVariant.updateMany({
          where: { id: variantId },
          data: { stock: { increment: quantity } },
        });
      }
      if (done.couponId) {
        await tx.coupon.updateMany({
          where: { id: done.couponId, usedCount: { gt: 0 } },
          data: { usedCount: { decrement: 1 } },
        });
      }
    }
    await tx.returnRequest.updateMany({
      where: { orderId, status: ReturnStatus.REQUESTED },
      data: {
        status: ReturnStatus.REFUNDED,
        decidedById: actorId,
        decidedAt: new Date(),
      },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        from,
        to: OrderStatus.REFUNDED,
        actorId,
        note: RESTOCK.includes(from)
          ? "Ödeme iade edildi, stok geri döndü"
          : "Ödeme iade edildi",
      },
    });
    await recordAudit(actorId, "order.refund", "ORDER", orderId, { from }, tx);
  });
  log.info("refund.done", { orderId });
  await mailOrder(orderId, "refunded");
  return success;
}
