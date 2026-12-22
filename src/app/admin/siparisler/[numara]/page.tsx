import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import {
  InvoiceForm,
  OrderActions,
  ReturnDecision,
} from "@/components/admin/order-forms";
import {
  carrierName,
  OrderAddressBlock,
  OrderAmounts,
  OrderLines,
  OrderStatusBadge,
} from "@/components/shop/order-parts";
import { Role } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format-date";
import { orderAddress } from "@/lib/orders";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { getAdminOrder } from "@/server/order-admin";
import { canRefund } from "@/server/refunds";
import { formatKurus } from "@/lib/money";
import { OrderStatus } from "@/generated/prisma/enums";

const t = tr.orders.admin;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const numberSchema = z.coerce.number().int().positive().max(2_147_483_647);

export default async function AdminOrderPage({
  params,
}: PageProps<"/admin/siparisler/[numara]">) {
  await requireStaff("/admin/siparisler", Role.SHOP_MANAGER);
  const number = numberSchema.safeParse((await params).numara);
  if (!number.success) notFound();
  const order = await getAdminOrder(number.data);
  if (!order) notFound();
  const address = orderAddress(order.addressSnapshot);

  return (
    <>
      <Link
        href="/admin/siparisler"
        className="mt-8 inline-block rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        ← {t.back}
      </Link>
      <SettingsSection
        title={tr.orders.number.replace("{number}", String(order.number))}
        lead={formatDateTime(order.createdAt)}
      >
        <div className="grid gap-4">
          <p>
            <OrderStatusBadge status={order.status} />
          </p>
          <dl className="grid gap-1 text-sm">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{t.contact}:</dt>
              <dd className="break-all">
                {order.contactEmail}
                {order.user.username ? ` (@${order.user.username})` : ""}
              </dd>
            </div>
            {order.paymentRef ? (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-muted-foreground">{t.payment}:</dt>
                <dd>{t.paymentRef.replace("{ref}", order.paymentRef)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </SettingsSection>
      <SettingsSection title={t.actions}>
        <OrderActions
          orderId={order.id}
          status={order.status}
          refundable={canRefund(order)}
        />
        {order.refundedKurus > 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {t.refundedAmount.replace(
              "{amount}",
              formatKurus(order.refundedKurus),
            )}
          </p>
        ) : null}
      </SettingsSection>
      {order.returns.length > 0 ? (
        <SettingsSection title={t.returnRequest}>
          <ul className="grid gap-6">
            {order.returns.map((request) => (
              <li key={request.id} className="grid gap-2 text-sm">
                <p className="flex flex-wrap gap-x-3">
                  <span className="font-medium">
                    {t.returnReason.replace(
                      "{reason}",
                      tr.returns.reasons[request.reason],
                    )}
                  </span>
                  <time
                    dateTime={request.createdAt.toISOString()}
                    className="text-muted-foreground"
                  >
                    {formatDateTime(request.createdAt)}
                  </time>
                </p>
                {request.details ? (
                  <p className="whitespace-pre-line">
                    {t.returnDetails.replace("{details}", request.details)}
                  </p>
                ) : null}
                {request.status === "REQUESTED" ? (
                  <ReturnDecision
                    requestId={request.id}
                    shipped={
                      order.status === "SHIPPED" || order.status === "DELIVERED"
                    }
                  />
                ) : (
                  <p className="text-muted-foreground">
                    {request.status === "REJECTED"
                      ? tr.returns.statusRejected.replace(
                          "{note}",
                          request.decisionNote ?? "",
                        )
                      : tr.returns.statusRefunded}
                    {request.decidedBy?.username
                      ? ` (@${request.decidedBy.username})`
                      : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </SettingsSection>
      ) : null}
      {INVOICEABLE.includes(order.status) ? (
        <SettingsSection title={t.invoice}>
          <InvoiceForm
            orderId={order.id}
            orderNumber={order.number}
            current={order.invoiceNumber}
          />
        </SettingsSection>
      ) : null}
      {order.shipments.length > 0 ? (
        <SettingsSection title={tr.orders.shipping}>
          <ul className="grid gap-2">
            {order.shipments.map((shipment) => (
              <li key={shipment.id}>
                {tr.orders.tracking
                  .replace("{carrier}", carrierName(shipment.carrier))
                  .replace("{tracking}", shipment.trackingNo)}
              </li>
            ))}
          </ul>
        </SettingsSection>
      ) : null}
      <SettingsSection title={tr.orders.items}>
        <div className="grid gap-4">
          <OrderLines items={order.items} />
          <OrderAmounts order={order} />
        </div>
      </SettingsSection>
      {address ? (
        <SettingsSection title={tr.orders.address}>
          <OrderAddressBlock address={address} />
        </SettingsSection>
      ) : null}
      <SettingsSection title={tr.orders.history}>
        <ol className="grid gap-3 text-sm">
          {order.events.map((event) => (
            <li key={event.id} className="grid gap-0.5">
              <p className="flex flex-wrap gap-x-3">
                <span className="font-medium">
                  {tr.orders.status[event.to]}
                </span>
                <time
                  dateTime={event.createdAt.toISOString()}
                  className="text-muted-foreground"
                >
                  {formatDateTime(event.createdAt)}
                </time>
                <span className="text-muted-foreground">
                  {event.actor
                    ? event.actor.username
                      ? `@${event.actor.username}`
                      : event.actor.name
                    : t.system}
                </span>
              </p>
              {event.note ? (
                <p className="text-muted-foreground">{event.note}</p>
              ) : null}
            </li>
          ))}
        </ol>
      </SettingsSection>
    </>
  );
}

const INVOICEABLE: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.REFUNDED,
];
