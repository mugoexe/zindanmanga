import { Prisma } from "@/generated/prisma/client";
import { OrderStatus, ShipmentStatus } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { MANUAL_NEXT } from "@/lib/orders";
import { failure, success, type ActionResult } from "@/server/result";
import { mailOrder } from "@/server/order-mail";
import { releaseOrder } from "@/server/orders";

// Sipariş yönetimi (SHOP_MANAGER ve ADMIN). Her geçiş koşullu güncellemeyle
// yapılır ("durum hâlâ X ise"): iki yönetici aynı anda basarsa biri kazanır,
// diğeri "durum değişti" görür. Her işlem yönetim kaydına yazılır.

export const ADMIN_ORDER_PAGE_SIZE = 50;

const CONFLICT = failure(409, "STATUS_CHANGED");

export async function listAdminOrders(status?: OrderStatus, cursor?: string) {
  const rows = await db.order.findMany({
    where: status ? { status } : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ADMIN_ORDER_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: {
      id: true,
      number: true,
      status: true,
      totalKurus: true,
      createdAt: true,
      contactEmail: true,
      _count: { select: { items: true } },
    },
  });
  return {
    orders: rows.slice(0, ADMIN_ORDER_PAGE_SIZE),
    next:
      rows.length > ADMIN_ORDER_PAGE_SIZE
        ? rows[ADMIN_ORDER_PAGE_SIZE - 1]!.id
        : null,
  };
}

export function getAdminOrder(number: number) {
  return db.order.findUnique({
    where: { number },
    include: {
      items: true,
      shipments: { orderBy: { createdAt: "asc" } },
      events: {
        orderBy: { createdAt: "asc" },
        include: { actor: { select: { name: true, username: true } } },
      },
      user: { select: { name: true, username: true } },
    },
  });
}

export type AdminOrder = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;

async function currentStatus(orderId: string) {
  return (
    await db.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    })
  )?.status;
}

/** Hazırlanıyor ve teslim edildi işaretleri; iptal `cancelOrder` ile. */
export async function setOrderStatus(
  actorId: string,
  orderId: string,
  to: "PREPARING" | "DELIVERED",
): Promise<ActionResult> {
  const from = await currentStatus(orderId);
  if (!from) return failure(404, "NOT_FOUND");
  if (!MANUAL_NEXT[from]?.includes(to)) return CONFLICT;
  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: from },
      data: { status: to },
    });
    if (count !== 1) return false;
    if (to === OrderStatus.DELIVERED) {
      await tx.shipment.updateMany({
        where: { orderId, status: ShipmentStatus.IN_TRANSIT },
        data: { status: ShipmentStatus.DELIVERED, deliveredAt: new Date() },
      });
    }
    await tx.orderEvent.create({ data: { orderId, from, to, actorId } });
    await recordAudit(
      actorId,
      "order.status",
      "ORDER",
      orderId,
      { from, to },
      tx,
    );
    return true;
  });
  return changed ? success : CONFLICT;
}

/** Kargo bilgisi girilir ve sipariş kargoya verilmiş olur; okura e-posta gider. */
export async function shipOrder(
  actorId: string,
  orderId: string,
  input: { carrier: string; trackingNo: string },
): Promise<ActionResult> {
  const from = await currentStatus(orderId);
  if (!from) return failure(404, "NOT_FOUND");
  if (from !== OrderStatus.PREPARING) return CONFLICT;
  try {
    const changed = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.PREPARING },
        data: { status: OrderStatus.SHIPPED },
      });
      if (count !== 1) return false;
      await tx.shipment.create({
        data: {
          orderId,
          carrier: input.carrier,
          trackingNo: input.trackingNo,
          status: ShipmentStatus.IN_TRANSIT,
          shippedAt: new Date(),
        },
      });
      await tx.orderEvent.create({
        data: { orderId, from, to: OrderStatus.SHIPPED, actorId },
      });
      await recordAudit(actorId, "order.ship", "ORDER", orderId, input, tx);
      return true;
    });
    if (!changed) return CONFLICT;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return failure(409, "TRACKING_TAKEN");
    }
    throw error;
  }
  await mailOrder(orderId, "shipped");
  return success;
}

/**
 * İptal: stok ve kupon geri döner. Ödenmiş siparişte para iadesi şimdilik
 * iyzico panelinden elle yapılır (otomatik iade Blok F); geçmişe not düşülür.
 */
export async function cancelOrder(
  actorId: string,
  orderId: string,
): Promise<ActionResult> {
  const from = await currentStatus(orderId);
  if (!from) return failure(404, "NOT_FOUND");
  if (!MANUAL_NEXT[from]?.includes(OrderStatus.CANCELLED)) return CONFLICT;

  if (from === OrderStatus.PENDING) {
    if (!(await releaseOrder(orderId, "Yönetim iptal etti", actorId))) {
      return CONFLICT;
    }
    await recordAudit(actorId, "order.cancel", "ORDER", orderId, { from });
    return success;
  }

  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: from },
      data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() },
    });
    if (count !== 1) return false;
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        couponId: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });
    for (const { variantId, quantity } of order.items) {
      if (!variantId) continue;
      await tx.productVariant.updateMany({
        where: { id: variantId },
        data: { stock: { increment: quantity } },
      });
    }
    if (order.couponId) {
      await tx.coupon.updateMany({
        where: { id: order.couponId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId,
        from,
        to: OrderStatus.CANCELLED,
        actorId,
        note: "Yönetim iptal etti; ödeme iadesi iyzico panelinden yapılmalı",
      },
    });
    await recordAudit(actorId, "order.cancel", "ORDER", orderId, { from }, tx);
    return true;
  });
  if (!changed) return CONFLICT;
  await mailOrder(orderId, "cancelled");
  return success;
}
