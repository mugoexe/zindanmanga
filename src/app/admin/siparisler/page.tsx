import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { OrderStatusBadge } from "@/components/shop/order-parts";
import { ButtonLink } from "@/components/ui/button-link";
import { OrderStatus, Role } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format-date";
import { formatKurus } from "@/lib/money";
import { STATUS_SLUGS, statusOf } from "@/lib/orders";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listAdminOrders } from "@/server/order-admin";
import { listOpenReturns } from "@/server/returns";

const t = tr.orders.admin;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const searchSchema = z.object({
  durum: z.string().optional().catch(undefined),
  imlec: z.uuid().optional().catch(undefined),
});

const FILTERS: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.PENDING,
  OrderStatus.CANCELLED,
];

const link =
  "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function AdminOrdersPage({
  searchParams,
}: PageProps<"/admin/siparisler">) {
  await requireStaff("/admin/siparisler", Role.SHOP_MANAGER);
  const { durum, imlec } = searchSchema.parse(await searchParams);
  const status = statusOf(durum);
  const [{ orders, next }, returns] = await Promise.all([
    listAdminOrders(status, imlec),
    listOpenReturns(),
  ]);
  const filterHref = (value?: OrderStatus) =>
    value
      ? `/admin/siparisler?durum=${STATUS_SLUGS[value]}`
      : "/admin/siparisler";

  return (
    <>
      <SettingsSection title={t.returns}>
        {returns.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.noReturns}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {returns.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center gap-x-3"
              >
                <Link
                  href={`/admin/siparisler/${request.order.number}`}
                  className={`font-semibold ${link}`}
                >
                  #{request.order.number}
                </Link>
                <span>{tr.returns.reasons[request.reason]}</span>
                <OrderStatusBadge status={request.order.status} />
                <span className="text-muted-foreground">
                  {formatDateTime(request.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      <SettingsSection title={t.title} lead={t.lead}>
        <nav aria-label={t.filter} className="mb-6">
          <ul className="flex flex-wrap gap-2">
            {[undefined, ...FILTERS].map((value) => (
              <li key={value ?? "all"}>
                <ButtonLink
                  href={filterHref(value)}
                  size="sm"
                  variant={value === status ? "default" : "outline"}
                  aria-current={value === status ? "page" : undefined}
                >
                  {value ? tr.orders.status[value] : t.all}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </nav>
        {orders.length === 0 ? (
          <p className="text-muted-foreground">{t.empty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pe-4 font-medium">
                    {t.columns.number}
                  </th>
                  <th scope="col" className="py-2 pe-4 font-medium">
                    {t.columns.date}
                  </th>
                  <th scope="col" className="py-2 pe-4 font-medium">
                    {t.columns.customer}
                  </th>
                  <th scope="col" className="py-2 pe-4 font-medium">
                    {t.columns.items}
                  </th>
                  <th scope="col" className="py-2 pe-4 text-right font-medium">
                    {t.columns.total}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {t.columns.status}
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-t border-border">
                    <td className="py-2 pe-4">
                      <Link
                        href={`/admin/siparisler/${order.number}`}
                        className={`font-semibold ${link}`}
                      >
                        #{order.number}
                      </Link>
                    </td>
                    <td className="py-2 pe-4 whitespace-nowrap">
                      {formatDateTime(order.createdAt)}
                    </td>
                    <td className="py-2 pe-4 break-all">
                      {order.contactEmail}
                    </td>
                    <td className="py-2 pe-4 tabular-nums">
                      {order._count.items}
                    </td>
                    <td className="py-2 pe-4 text-right tabular-nums">
                      {formatKurus(order.totalKurus)}
                    </td>
                    <td className="py-2">
                      <OrderStatusBadge status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {next && (
          <ButtonLink
            href={`/admin/siparisler?${status ? `durum=${STATUS_SLUGS[status]}&` : ""}imlec=${next}`}
            variant="outline"
            className="mt-6"
          >
            {t.next}
          </ButtonLink>
        )}
      </SettingsSection>
    </>
  );
}
