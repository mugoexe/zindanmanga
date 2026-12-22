import { multiLine } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.returns.validation;

export const RETURN_REASONS = [
  "CHANGED_MIND",
  "DAMAGED",
  "WRONG_ITEM",
  "NOT_DELIVERED",
  "OTHER",
] as const;

export const returnRequestSchema = z.object({
  reason: z.enum(RETURN_REASONS, t.reason),
  details: multiLine(1000, t.details).optional(),
});

export const rejectReturnSchema = z.object({
  note: z.string().trim().min(10, t.note).max(500, t.note),
});

export const invoiceSchema = z.object({
  number: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,40}$/, t.invoiceNumber),
});
