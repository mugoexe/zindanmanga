import { CARRIERS } from "@/lib/orders";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.orders.admin.validation;

export const shipSchema = z.object({
  carrier: z.enum(CARRIERS, t.carrier),
  trackingNo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{4,60}$/, t.trackingNo),
});

export const statusChangeSchema = z.object({
  to: z.enum(["PREPARING", "DELIVERED", "CANCELLED", "REFUNDED"]),
});
