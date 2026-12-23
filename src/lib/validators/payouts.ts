import { z } from "zod";
import { PAYOUT_MIN } from "@/lib/tips";
import { singleLine } from "@/lib/validators/text";
import tr from "@/messages/tr.json";

const t = tr.payouts;
const emptyToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

export const payoutRequestSchema = z.object({
  amount: z.coerce
    .number(t.amountInvalid)
    .int(t.amountInvalid)
    .min(PAYOUT_MIN, t.amountInvalid),
});

export const payoutReviewSchema = z.discriminatedUnion("action", [
  z.object({ id: z.uuid(), action: z.literal("APPROVE") }),
  z.object({
    id: z.uuid(),
    action: z.literal("PAY"),
    reference: z.preprocess(
      emptyToNull,
      singleLine(120, t.referenceInvalid).nullable().default(null),
    ),
  }),
  z.object({
    id: z.uuid(),
    action: z.literal("REJECT"),
    reason: singleLine(500, t.reasonInvalid),
  }),
]);

/** Yönetim formları: ödeme referansı ve ret gerekçesi. */
export const payoutPaySchema = z.object({
  reference: z.preprocess(
    emptyToNull,
    singleLine(120, t.referenceInvalid).nullable().default(null),
  ),
});
export const payoutRejectSchema = z.object({
  reason: singleLine(500, t.reasonInvalid),
});
