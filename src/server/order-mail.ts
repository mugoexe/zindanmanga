import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format-date";
import { legalPlainText } from "@/lib/legal-text";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { formatKurus } from "@/lib/money";
import { isCarrier, orderAddress, TERMS_VERSION } from "@/lib/orders";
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
      subtotalKurus: true,
      shippingKurus: true,
      discountKurus: true,
      totalKurus: true,
      addressSnapshot: true,
      termsVersion: true,
      termsAcceptedAt: true,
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
  const amount = (template: string, kurus: number) =>
    template.replace("{amount}", formatKurus(kurus));
  const address = orderAddress(order.addressSnapshot);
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
    summary: [
      amount(t.summary.subtotal, order.subtotalKurus),
      order.shippingKurus > 0
        ? amount(t.summary.shipping, order.shippingKurus)
        : t.summary.freeShipping,
      ...(order.discountKurus > 0
        ? [amount(t.summary.discount, order.discountKurus)]
        : []),
      amount(t.summary.total, order.totalKurus),
    ].join("\n"),
    address: address
      ? [
          address.fullName,
          address.line,
          `${address.district} / ${address.city}${address.postalCode ? ` ${address.postalCode}` : ""}`,
          address.phone,
        ].join("\n")
      : "",
    note,
  };
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
  try {
    await sendMail({
      to: order.contactEmail,
      subject: fill(t.subjects[kind]),
      text:
        kind === "received"
          ? `${fill(t.received)}\n\n${contract(order)}`
          : fill(t[kind]),
    });
  } catch (error) {
    log.error("order.mail_failed", { orderId, kind, error });
  }
}

/**
 * Mesafeli satışta sözleşme kalıcı veri saklayıcısıyla verilir: onaylanan
 * metinler sipariş e-postasına eklenir. Metinler değişince TERMS_VERSION da
 * değişir; e-posta ödemeden hemen sonra gittiği için metin onaylananla aynıdır.
 */
function contract(order: {
  termsVersion: string | null;
  termsAcceptedAt: Date | null;
}): string {
  const intro = t.contract
    .replace("{version}", order.termsVersion ?? TERMS_VERSION)
    .replace(
      "{accepted}",
      order.termsAcceptedAt
        ? t.acceptedAt.replace("{date}", formatDateTime(order.termsAcceptedAt))
        : "",
    );
  return [
    intro,
    legalPlainText("on-bilgilendirme"),
    legalPlainText("mesafeli-satis"),
    legalPlainText("iade-ve-cayma"),
  ].join("\n\n");
}
