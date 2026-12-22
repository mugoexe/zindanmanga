import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { OrderStatusBadge } from "@/components/shop/order-parts";
import { ButtonLink } from "@/components/ui/button-link";
import { formatDate } from "@/lib/format-date";
import { formatKurus } from "@/lib/money";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listOwnOrders } from "@/server/orders";

const t = tr.orders;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const searchSchema = z.object({ imlec: z.uuid().optional().catch(undefined) });

export default async function OrdersPage({
  searchParams,
}: PageProps<"/hesap/siparisler">) {
  const user = await requireUser("/hesap/siparisler");
  const { imlec } = searchSchema.parse(await searchParams);
  const { orders, next } = await listOwnOrders(user.id, imlec);

  return (
    <SettingsSection title={t.title} lead={t.lead}>
      {orders.length === 0 ? (
        <div className="grid justify-items-start gap-4">
          <p className="text-muted-foreground">{t.empty}</p>
          <ButtonLink href="/magaza" variant="outline">
            {t.toShop}
          </ButtonLink>
        </div>
      ) : (
        <ul className="grid gap-3">
          {orders.map((order) => {
            const label = t.number.replace("{number}", String(order.number));
            const rest = order._count.items - order.items.length;
            return (
              <li
                key={order.id}
                className="grid gap-1 rounded-lg border border-border p-4"
              >
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link
                    href={`/hesap/siparisler/${order.number}`}
                    className="rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {label}
                  </Link>
                  <OrderStatusBadge status={order.status} />
                  <span className="ms-auto font-semibold tabular-nums">
                    {formatKurus(order.totalKurus)}
                  </span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(order.createdAt)}
                  {" · "}
                  {order.items
                    .map((item) => `${item.productName} × ${item.quantity}`)
                    .join(", ")}
                  {rest > 0
                    ? ` ${t.more.replace("{count}", String(rest))}`
                    : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {next && (
        <ButtonLink
          href={`/hesap/siparisler?imlec=${next}`}
          variant="outline"
          className="mt-6"
        >
          {t.older}
        </ButtonLink>
      )}
    </SettingsSection>
  );
}
