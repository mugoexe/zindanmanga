"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { newWorkSchema, workSchema } from "@/lib/validators/work";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import {
  createWork,
  deleteWork,
  removeCover,
  setCover,
  updateWork,
} from "@/server/works";

const INVALID = failure(400, "INVALID_INPUT");
const idSchema = z.uuid();

function refresh<T extends ActionResult>(result: T): T {
  if (!result.error) revalidatePath("/studyo", "layout");
  return result;
}

export async function createWorkAction(
  input: unknown,
): Promise<ActionResult & { workId?: string }> {
  const user = await requireUser("/studyo/yeni");
  const parsed = newWorkSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return refresh(await createWork(user, parsed.data));
}

export async function updateWorkAction(
  workId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  const parsed = workSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  return refresh(await updateWork(user.id, id.data, parsed.data));
}

export async function deleteWorkAction(workId: unknown): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  if (!id.success) return INVALID;
  return refresh(await deleteWork(user.id, id.data));
}

export async function setCoverAction(
  workId: unknown,
  data: FormData,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  const file = z.instanceof(File).safeParse(data.get("file"));
  if (!id.success || !file.success) return INVALID;
  return refresh(await setCover(user.id, id.data, file.data));
}

export async function removeCoverAction(
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  if (!id.success) return INVALID;
  return refresh(await removeCover(user.id, id.data));
}
