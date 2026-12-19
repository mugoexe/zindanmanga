"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import { ratingSchema } from "@/lib/validators/rating";
import { birthDateSchema } from "@/lib/validators/reading";
import { requireStaff, requireUser } from "@/server/guards";
import { deleteRating, saveRating } from "@/server/ratings";
import { setEditorPick } from "@/server/shelves";
import { answerAge } from "@/server/reading";
import { failure, type ActionResult } from "@/server/result";

const slugSchema = z.string().regex(/^[a-z0-9-]{1,140}$/);

export async function answerAgeAction(
  slug: unknown,
  input: unknown,
): Promise<ActionResult> {
  const path = slugSchema.safeParse(slug).data;
  const user = await requireUser(path ? `/eser/${path}` : "/");
  const parsed = birthDateSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  return answerAge(user.id, parsed.data.birthDate);
}

export async function saveRatingAction(
  workId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const id = z.uuid().safeParse(workId);
  const values = ratingSchema.safeParse(input);
  if (!id.success || !values.success) return failure(400, "INVALID_INPUT");
  const result = await saveRating(user, id.data, values.data);
  refresh();
  return result;
}

export async function deleteRatingAction(
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const id = z.uuid().safeParse(workId);
  if (!id.success) return failure(400, "INVALID_INPUT");
  const result = await deleteRating(user.id, id.data);
  refresh();
  return result;
}

export async function setEditorPickAction(
  workId: unknown,
  isPicked: unknown,
): Promise<ActionResult> {
  const user = await requireStaff("/", Role.EDITOR);
  const id = z.uuid().safeParse(workId);
  const value = z.boolean().safeParse(isPicked);
  if (!id.success || !value.success) return failure(400, "INVALID_INPUT");
  const result = await setEditorPick(user.id, id.data, value.data);
  refresh();
  return result;
}
