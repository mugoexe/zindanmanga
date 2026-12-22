import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/generated/prisma/enums";
import { formatKurus } from "@/lib/money";
import { isCarrier, type OrderAddress } from "@/lib/orders";
import tr from "@/messages/tr.json";

const t = tr.orders;

const MUTED: readonly OrderStatus[] = ["PENDING", "CANCELLED", "REFUNDED"];

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant={MUTED.includes(status) ? "secondary" : "default"}>
      {t.status[status]}
    </Badge>
  );
}

export function carrierName(carrier: string): string {
  return isCarrier(carrier) ? t.carriers[carrier] : carrier;
}

export function OrderAddressBlock({ address }: { address: OrderAddress }) {
  return (
    <address className="text-sm leading-relaxed not-italic">
      {address.fullName}
      <br />
      {address.line}
      <br />
      {address.district} / {address.city}
      {address.postalCode ? ` ${address.postalCode}` : ""}
      <br />
      {address.phone}
    </address>
  );
}

interface Line {
  id: string;
  productName: string;
  variantName: string;
  unitPriceKurus: number;
  quantity: number;
}

interface Amounts {
  subtotalKurus: number;
  shippingKurus: number;
  discountKurus: number;
  totalKurus: number;
  couponCode: string | null;
}

export function OrderLines({ items }: { items: Line[] }) {
  return (
    <ul className="grid gap-2">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap justify-between gap-x-4">
          <span>
            {item.productName}{" "}
            <span className="text-muted-foreground">
              ({item.variantName}) × {item.quantity}
            </span>
          </span>
          <span className="tabular-nums">
            {formatKurus(item.unitPriceKurus * item.quantity)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function OrderAmounts({ order }: { order: Amounts }) {
  const c = tr.cart;
  const rows: [string, string][] = [
    [c.subtotal, formatKurus(order.subtotalKurus)],
    ...(order.discountKurus > 0
      ? [
          [
            c.discount.replace("{code}", order.couponCode ?? ""),
            `−${formatKurus(order.discountKurus)}`,
          ] as [string, string],
        ]
      : []),
    [
      c.shipping,
      order.shippingKurus === 0
        ? c.freeShipping
        : formatKurus(order.shippingKurus),
    ],
  ];
  return (
    <dl className="grid gap-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t border-border pt-2 text-base font-semibold">
        <dt>{c.total}</dt>
        <dd className="tabular-nums">{formatKurus(order.totalKurus)}</dd>
      </div>
    </dl>
  );
}
