"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import {
  appealDecisionSchema,
  appealSchema,
  chapterReviewSchema,
  decisionSchema,
  reportSchema,
  targetSchema,
} from "@/lib/validators/moderation";
import { reviewChapter } from "@/server/chapters";
import { claimDecisionSchema } from "@/lib/validators/copyright";
import { decideClaim } from "@/server/copyright";
import { requireStaff, requireUser } from "@/server/guards";
import { appeal, decide, decideAppeal, report } from "@/server/moderation";
import tr from "@/messages/tr.json";
import { failure, type ActionResult } from "@/server/result";

const INVALID = failure(400, "INVALID_INPUT");

export async function reportAction(
  target: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const place = targetSchema.safeParse(target);
  const values = reportSchema.safeParse(input);
  if (!place.success || !values.success) return INVALID;
  return report(user, place.data, values.data);
}

export async function decideAction(
  target: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireStaff("/moderasyon", Role.MODERATOR);
  const place = targetSchema.safeParse(target);
  const values = decisionSchema.safeParse(input);
  if (!place.success || !values.success) return INVALID;
  const result = await decide(user, place.data, values.data);
  // Kuyruk sayfası tarayıcıda da eski hâliyle kalmasın.
  revalidatePath("/moderasyon");
  refresh();
  return result;
}

export async function appealAction(
  actionId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/kararlar");
  const id = z.uuid().safeParse(actionId);
  const values = appealSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  const result = await appeal(user.id, id.data, values.data.text);
  refresh();
  return result;
}

export async function decideAppealAction(
  appealId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireStaff("/moderasyon/itirazlar", Role.MODERATOR);
  const id = z.uuid().safeParse(appealId);
  const values = appealDecisionSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  const result = await decideAppeal(user, id.data, values.data);
  refresh();
  return result;
}

export async function reviewChapterAction(
  chapterId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireStaff("/moderasyon/onay", Role.MODERATOR);
  const id = z.uuid().safeParse(chapterId);
  const values = chapterReviewSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  const { decision, note } = values.data;
  const result = await reviewChapter(
    user,
    id.data,
    decision === "approve",
    note || tr.moderation.review.approved,
  );
  revalidatePath("/moderasyon/onay");
  return result;
}

export async function decideClaimAction(
  claimId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireStaff("/moderasyon/telif", Role.MODERATOR);
  const id = z.uuid().safeParse(claimId);
  const values = claimDecisionSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  const result = await decideClaim(
    user,
    id.data,
    values.data.decision === "remove",
    values.data.note,
  );
  revalidatePath("/moderasyon/telif");
  return result;
}
