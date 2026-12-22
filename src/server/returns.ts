import { Prisma } from "@/generated/prisma/client";
import {
  OrderStatus,
  ReturnStatus,
  type ReturnReason,
} from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { mailOrder } from "@/server/order-mail";
import { refundOrder } from "@/server/refunds";
import { failure, success, type ActionResult } from "@/server/result";

// Okurun iade ya da iptal talebi ve yönetimin kararı. Onay parayı iade eder
// (server/refunds.ts); ret bir açıklamayla okura bildirilir.

/** Cayma hakkı: teslimden sonra 14 gün (Mesafeli Sözleşmeler Yönetmeliği). */
export const RETURN_WINDOW_DAYS = 14;

const OPEN_FOR_REQUEST: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

/** Teslim tarihi: kargo kaydında, yoksa "teslim edildi" geçişinde. */
async function deliveredAt(orderId: string): Promise<Date | null> {
  const [shipment, event] = await Promise.all([
    db.shipment.findFirst({
      where: { orderId, deliveredAt: { not: null } },
      orderBy: { deliveredAt: "desc" },
      select: { deliveredAt: true },
    }),
    db.orderEvent.findFirst({
      where: { orderId, to: OrderStatus.DELIVERED },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  return shipment?.deliveredAt ?? event?.createdAt ?? null;
}

/** Talep açılabilir mi; açılamıyorsa nedeni. */
export async function returnProblem(
  order: { id: string; status: OrderStatus },
  now = new Date(),
): Promise<"STATUS" | "WINDOW" | null> {
  if (!OPEN_FOR_REQUEST.includes(order.status)) return "STATUS";
  if (order.status === OrderStatus.DELIVERED) {
    const at = await deliveredAt(order.id);
    const limit = RETURN_WINDOW_DAYS * 24 * 60 * 60_000;
    if (at && now.getTime() - at.getTime() > limit) return "WINDOW";
  }
  return null;
}

export async function requestReturn(
  userId: string,
  orderNumber: number,
  input: { reason: ReturnReason; details?: string },
  now = new Date(),
): Promise<ActionResult> {
  // Başkasının siparişi bulunamaz (IDOR).
  const order = await db.order.findFirst({
    where: { number: orderNumber, userId },
    select: { id: true, status: true },
  });
  if (!order) return failure(404, "NOT_FOUND");
  const problem = await returnProblem(order, now);
  if (problem === "WINDOW") return failure(409, "RETURN_WINDOW");
  if (problem) return failure(409, "STATUS_CHANGED");
  try {
    await db.returnRequest.create({
      data: {
        orderId: order.id,
        userId,
        reason: input.reason,
        details: input.details || null,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return failure(409, "RETURN_OPEN");
    }
    throw error;
  }
  return success;
}

/** Talep onaylanır: tutarın tamamı iade edilir, talep kapanır. */
export async function approveReturn(
  actorId: string,
  requestId: string,
  ip: string,
): Promise<ActionResult> {
  const request = await db.returnRequest.findUnique({
    where: { id: requestId },
    select: { orderId: true, status: true },
  });
  if (!request) return failure(404, "NOT_FOUND");
  if (request.status !== ReturnStatus.REQUESTED) {
    return failure(409, "STATUS_CHANGED");
  }
  return refundOrder(actorId, request.orderId, ip);
}

export async function rejectReturn(
  actorId: string,
  requestId: string,
  note: string,
): Promise<ActionResult> {
  const request = await db.returnRequest.findUnique({
    where: { id: requestId },
    select: { orderId: true },
  });
  if (!request) return failure(404, "NOT_FOUND");
  const { count } = await db.returnRequest.updateMany({
    where: { id: requestId, status: ReturnStatus.REQUESTED },
    data: {
      status: ReturnStatus.REJECTED,
      decidedById: actorId,
      decidedAt: new Date(),
      decisionNote: note,
    },
  });
  if (count !== 1) return failure(409, "STATUS_CHANGED");
  await recordAudit(actorId, "return.reject", "ORDER", request.orderId, {
    requestId,
  });
  await mailOrder(request.orderId, "returnRejected", note);
  return success;
}

export function listOpenReturns() {
  return db.returnRequest.findMany({
    where: { status: ReturnStatus.REQUESTED },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      reason: true,
      createdAt: true,
      order: { select: { number: true, status: true, totalKurus: true } },
    },
  });
}
