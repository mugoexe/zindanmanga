import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { OrderStatus } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { INVOICE_MAX_BYTES } from "@/lib/orders";
import { deleteObject, getObject, putObject } from "@/lib/storage";
import { scanBuffer } from "@/lib/virus-scan";
import { mailOrder } from "@/server/order-mail";
import { failure, success, type ActionResult } from "@/server/result";

// Fatura şimdilik elle kesilir (e-arşiv portalı ya da entegratör), PDF'i
// siparişe yüklenir. Dosya depoda gizli durur, yalnızca indirme ucundan çıkar.

const INVOICEABLE: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.REFUNDED,
];

const isPdf = (data: Uint8Array) =>
  data.length > 5 && new TextDecoder().decode(data.subarray(0, 5)) === "%PDF-";

export async function attachInvoice(
  actorId: string,
  orderId: string,
  number: string,
  file: File,
): Promise<ActionResult> {
  if (file.size === 0 || file.size > INVOICE_MAX_BYTES) {
    return failure(413, "INVOICE_FILE");
  }
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { status: true, invoiceKey: true, invoiceNumber: true },
  });
  if (!order) return failure(404, "NOT_FOUND");
  if (!INVOICEABLE.includes(order.status)) {
    return failure(409, "STATUS_CHANGED");
  }
  const data = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(data)) return failure(415, "INVOICE_FILE");
  if (env.CLAMAV_URL) {
    const scan = await scanBuffer(data, env.CLAMAV_URL);
    if (scan.infected) {
      log.warn("invoice.infected", { orderId, signature: scan.signature });
      return failure(422, "INVOICE_FILE");
    }
  }
  const key = `invoices/${orderId}/${randomUUID()}.pdf`;
  await putObject(
    key,
    Buffer.from(data),
    "application/pdf",
    "private, no-store",
  );
  try {
    await db.order.update({
      where: { id: orderId },
      data: { invoiceNumber: number, invoiceKey: key, invoicedAt: new Date() },
    });
  } catch (error) {
    await deleteObject(key);
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return failure(409, "INVOICE_NUMBER_TAKEN");
    }
    throw error;
  }
  if (order.invoiceKey) await deleteObject(order.invoiceKey).catch(() => {});
  await recordAudit(actorId, "order.invoice", "ORDER", orderId, {
    number,
    replaced: order.invoiceNumber,
  });
  if (!order.invoiceKey) await mailOrder(orderId, "invoice");
  return success;
}

export async function readInvoice(
  orderId: string,
): Promise<{ number: string; data: Uint8Array } | null> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { invoiceKey: true, invoiceNumber: true },
  });
  if (!order?.invoiceKey || !order.invoiceNumber) return null;
  const data = await getObject(order.invoiceKey);
  return data ? { number: order.invoiceNumber, data } : null;
}
