import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import {
  carrierName,
  OrderAddressBlock,
  OrderAmounts,
  OrderLines,
  OrderStatusBadge,
} from "@/components/shop/order-parts";
import { ReturnForm } from "@/components/shop/return-form";
import { OrderStatus, ReturnStatus } from "@/generated/prisma/enums";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { orderAddress } from "@/lib/orders";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getOwnOrder } from "@/server/orders";
import { returnProblem } from "@/server/returns";

const t = tr.orders;

export const metadata: Metadata = { title: t.title, robots: { index: false } };
export const instant = false;

const numberSchema = z.coerce.number().int().positive().max(2_147_483_647);

export default async function OrderPage({
  params,
}: PageProps<"/hesap/siparisler/[numara]">) {
  const { numara } = await params;
  const user = await requireUser(
    `/hesap/siparisler/${encodeURIComponent(numara)}`,
  );
  const number = numberSchema.safeParse(numara);
  if (!number.success) notFound();
  // Başkasının siparişi de yok sayılır (IDOR).
  const order = await getOwnOrder(user.id, number.data);
  if (!order) notFound();
  const address = orderAddress(order.addressSnapshot);
  const open = order.returns[0]?.status === ReturnStatus.REQUESTED;
  const problem = open ? "OPEN" : await returnProblem(order);

  return (
    <>
      <Link
        href="/hesap/siparisler"
        className="mt-8 inline-block rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        ← {t.back}
      </Link>
      <SettingsSection
        title={t.number.replace("{number}", String(order.number))}
        lead={t.placedAt.replace("{date}", formatDate(order.createdAt))}
      >
        <div className="grid gap-4">
          <p>
            <OrderStatusBadge status={order.status} />
          </p>
          {order.status === OrderStatus.PENDING ? (
            <p className="text-sm text-muted-foreground">{t.pendingNote}</p>
          ) : null}
          {order.status === OrderStatus.CANCELLED ? (
            <p className="text-sm text-muted-foreground">{t.cancelledNote}</p>
          ) : null}
          {order.status === OrderStatus.REFUNDED ? (
            <p className="text-sm text-muted-foreground">{t.refundedNote}</p>
          ) : null}
        </div>
      </SettingsSection>
      <SettingsSection title={t.shipping}>
        {order.shipments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.noShipment}</p>
        ) : (
          <ul className="grid gap-2">
            {order.shipments.map((shipment) => (
              <li key={shipment.id}>
                {t.tracking
                  .replace("{carrier}", carrierName(shipment.carrier))
                  .replace("{tracking}", shipment.trackingNo)}
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      {PAID_ONCE.includes(order.status) ? (
        <SettingsSection title={t.invoice}>
          {order.invoiceNumber ? (
            <a
              href={`/api/fatura/${order.number}`}
              className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t.invoiceReady.replace("{number}", order.invoiceNumber)}
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">{t.invoicePending}</p>
          )}
        </SettingsSection>
      ) : null}
      <ReturnSection
        number={order.number}
        latest={order.returns[0] ?? null}
        problem={problem}
      />
      <SettingsSection title={t.items}>
        <div className="grid gap-4">
          <OrderLines items={order.items} />
          <OrderAmounts order={order} />
        </div>
      </SettingsSection>
      {address ? (
        <SettingsSection title={t.address}>
          <OrderAddressBlock address={address} />
        </SettingsSection>
      ) : null}
      <SettingsSection title={t.history}>
        <ol className="grid gap-2 text-sm">
          {order.events.map((event) => (
            <li key={event.id} className="flex flex-wrap gap-x-3">
              <span className="font-medium">{t.status[event.to]}</span>
              <time
                dateTime={event.createdAt.toISOString()}
                className="text-muted-foreground"
              >
                {formatDateTime(event.createdAt)}
              </time>
            </li>
          ))}
        </ol>
      </SettingsSection>
    </>
  );
}

const PAID_ONCE: readonly OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.REFUNDED,
];

function ReturnSection({
  number,
  latest,
  problem,
}: {
  number: number;
  latest: {
    status: ReturnStatus;
    createdAt: Date;
    decisionNote: string | null;
  } | null;
  problem: "OPEN" | "STATUS" | "WINDOW" | null;
}) {
  const r = tr.returns;
  // Talep açılamıyor ve geçmiş talep de yoksa bölüm hiç görünmez.
  if (!latest && problem === "STATUS") return null;
  let status: string | null = null;
  if (latest?.status === ReturnStatus.REQUESTED) {
    status = r.statusOpen.replace("{date}", formatDate(latest.createdAt));
  } else if (latest?.status === ReturnStatus.REJECTED) {
    status = r.statusRejected.replace("{note}", latest.decisionNote ?? "");
  } else if (latest?.status === ReturnStatus.REFUNDED) {
    status = r.statusRefunded;
  }
  return (
    <SettingsSection
      title={r.title}
      lead={problem === null ? r.lead : undefined}
    >
      <div className="grid gap-4">
        {status ? <p role="status">{status}</p> : null}
        {latest?.status === ReturnStatus.REQUESTED ? (
          <p className="text-sm text-muted-foreground">{r.returnHow}</p>
        ) : null}
        {problem === "WINDOW" ? (
          <p className="text-sm text-muted-foreground">{r.windowClosed}</p>
        ) : null}
        {problem === null ? <ReturnForm orderNumber={number} /> : null}
      </div>
    </SettingsSection>
  );
}
