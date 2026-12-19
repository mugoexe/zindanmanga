import { multiLine, singleLine } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.copyright.validation;

export const claimSchema = z.object({
  url: z.string(t.url).trim().min(6, t.url).max(500, t.url),
  name: singleLine(100, t.name),
  email: z.email(t.email).max(200, t.email),
  original: multiLine(1000, t.original).pipe(z.string().min(3, t.original)),
  evidence: multiLine(4000, t.evidence).pipe(z.string().min(20, t.evidence)),
  statement: z.literal("on", t.statement),
});

export type ClaimInput = z.output<typeof claimSchema>;

export const claimDecisionSchema = z.object({
  decision: z.enum(["remove", "reject"], tr.moderation.validation.decision),
  note: multiLine(2000, tr.moderation.validation.note).pipe(
    z.string().min(1, tr.moderation.validation.note),
  ),
});
