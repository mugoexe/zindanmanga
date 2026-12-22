import { OrderStatus } from "@/generated/prisma/enums";
import { z } from "zod";

// Sipariş adreslerinde Türkçe durum adları ve kargo firmaları.

export const STATUS_SLUGS = {
  PENDING: "odeme-bekleniyor",
  PAID: "odendi",
  PREPARING: "hazirlaniyor",
  SHIPPED: "kargoda",
  DELIVERED: "teslim-edildi",
  CANCELLED: "iptal",
  REFUNDED: "iade",
} as const satisfies Record<OrderStatus, string>;

export function statusOf(slug: string | undefined): OrderStatus | undefined {
  return (Object.keys(STATUS_SLUGS) as OrderStatus[]).find(
    (status) => STATUS_SLUGS[status] === slug,
  );
}

/** Kargo firmaları; adları messages/tr.json içinde (orders.carriers). */
export const CARRIERS = [
  "yurtici",
  "aras",
  "mng",
  "ptt",
  "surat",
  "hepsijet",
  "trendyol",
  "ups",
  "diger",
] as const;

export type Carrier = (typeof CARRIERS)[number];

export const isCarrier = (value: string): value is Carrier =>
  (CARRIERS as readonly string[]).includes(value);

/**
 * Yönetimin elle yapabileceği geçişler. "İade edildi" parayı iyzico üzerinden
 * geri gönderir; ödemesi iptalden sonra gelen iptal siparişte de açılır.
 */
export const MANUAL_NEXT: Partial<Record<OrderStatus, readonly OrderStatus[]>> =
  {
    PENDING: [OrderStatus.CANCELLED],
    PAID: [OrderStatus.PREPARING, OrderStatus.REFUNDED],
    PREPARING: [OrderStatus.SHIPPED, OrderStatus.REFUNDED],
    SHIPPED: [OrderStatus.DELIVERED, OrderStatus.REFUNDED],
    DELIVERED: [OrderStatus.REFUNDED],
  };

/** Sözleşme metinlerinin sürümü; değişince yenisi yazılır, siparişe kaydedilir. */
export const TERMS_VERSION = "2026-12-23";

const snapshotSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  city: z.string(),
  district: z.string(),
  line: z.string(),
  postalCode: z.string().nullish(),
});

export type OrderAddress = z.infer<typeof snapshotSchema>;

/** Siparişe kopyalanan adres; bozuksa null (sayfa adressiz açılır). */
export function orderAddress(snapshot: unknown): OrderAddress | null {
  const parsed = snapshotSchema.safeParse(snapshot);
  return parsed.success ? parsed.data : null;
}

/** Fatura PDF'inin üst sınırı. */
export const INVOICE_MAX_BYTES = 2 * 1024 * 1024;
