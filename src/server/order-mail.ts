import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { formatKurus } from "@/lib/money";
import { isCarrier } from "@/lib/orders";
import tr from "@/messages/tr.json";

const t = tr.mail.order;

export type OrderMail =
  "received" | "shipped" | "refunded" | "returnRejected" | "invoice";

/**
 * Sipariş e-postası. Gönderilemezse sipariş bozulmaz, yalnızca günlüğe yazılır.
 * Adres siparişteki iletişim adresidir (hesap e-postası sonradan değişse de).
 */
export async function mailOrder(
  orderId: string,
  kind: OrderMail,
  note = "",
): Promise<void> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      contactEmail: true,
      totalKurus: true,
      items: {
        select: { productName: true, variantName: true, quantity: true },
      },
      shipments: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { carrier: true, trackingNo: true },
      },
    },
  });
  if (!order) return;
  const shipment = order.shipments[0];
  const values: Record<string, string> = {
    number: String(order.number),
    total: formatKurus(order.totalKurus),
    items: order.items
      .map(
        (item) =>
          `- ${item.productName} (${item.variantName}) × ${item.quantity}`,
      )
      .join("\n"),
    link: new URL(`/hesap/siparisler/${order.number}`, env.AUTH_URL).toString(),
    carrier: shipment
      ? isCarrier(shipment.carrier)
        ? tr.orders.carriers[shipment.carrier]
        : shipment.carrier
      : "",
    tracking: shipment?.trackingNo ?? "",
    note,
  };
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
  try {
    await sendMail({
      to: order.contactEmail,
      subject: fill(t.subjects[kind]),
      text: fill(t[kind]),
    });
  } catch (error) {
    log.error("order.mail_failed", { orderId, kind, error });
  }
}
