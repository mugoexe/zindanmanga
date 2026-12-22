import type { OrderStatus } from "@/generated/prisma/enums";

// Siparişin izin verilen durum geçişleri. Geri dönüş yoktur: kargolanan
// sipariş "hazırlanıyor"a dönmez. İptal ödeme alınmadan ya da kargodan önce
// olur (ödenmişse para iade edilir); kargodan sonrası iadedir (cayma hakkı).

const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["PREPARING", "CANCELLED"],
  PREPARING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "REFUNDED"],
  DELIVERED: ["REFUNDED"],
  CANCELLED: [],
  REFUNDED: [],
};

export const nextStatuses = (from: OrderStatus) => NEXT[from];

export const canTransition = (from: OrderStatus, to: OrderStatus) =>
  NEXT[from].includes(to);

export const isFinal = (status: OrderStatus) => NEXT[status].length === 0;

/** Ödemesi alınmış, iptal ya da iadede paranın geri verilmesi gereken durumlar. */
export const isPaid = (status: OrderStatus) =>
  status !== "PENDING" && status !== "CANCELLED";

/** Stok bu durumlarda siparişe ayrılmış sayılır; iptal ve iadede geri döner. */
export const holdsStock = (status: OrderStatus) =>
  status !== "CANCELLED" && status !== "REFUNDED";
