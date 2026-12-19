import {
  ModerationKind,
  ReportReason,
  ReportTarget,
} from "@/generated/prisma/enums";
import { isBlank, publicText } from "@/lib/validators/comment";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

export const MUTE_DAYS = [1, 7, 30] as const;

export const targetSchema = z.object({
  type: z.enum(ReportTarget),
  id: z.uuid(),
});

export type Target = z.output<typeof targetSchema>;

export const reportSchema = z.object({
  reason: z.enum(ReportReason, tr.report.validation.reason),
  details: publicText(1000, tr.report.validation.details),
});

export type ReportInput = z.output<typeof reportSchema>;

const note = (error: string) =>
  publicText(2000, error).refine((value) => !isBlank(value), error);

/** Şikâyet üzerine verilen karar. İtiraz kararları ayrıdır. */
export const DECISIONS = [
  ModerationKind.REMOVE,
  ModerationKind.WARN,
  ModerationKind.MUTE,
  ModerationKind.BAN,
  ModerationKind.REJECT,
] as const;

const v = tr.moderation.validation;

export const decisionSchema = z
  .object({
    kind: z.enum(DECISIONS, v.kind),
    days: z.coerce
      .number()
      .refine((value) => MUTE_DAYS.some((days) => days === value))
      .optional()
      .catch(undefined),
    note: note(v.note),
  })
  .refine((value) => value.kind !== "MUTE" || value.days !== undefined, {
    path: ["days"],
    error: v.days,
  });

export type DecisionInput = z.output<typeof decisionSchema>;

export const appealSchema = z.object({
  text: note(tr.decisions.validation),
});

export const appealDecisionSchema = z.object({
  decision: z.enum(["accept", "reject"], v.decision),
  note: note(v.note),
});

export type AppealDecisionInput = z.output<typeof appealDecisionSchema>;
