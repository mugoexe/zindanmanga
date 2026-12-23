"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { readingListSchema } from "@/lib/validators/reading-list";
import { setShowActivity } from "@/server/activity";
import { requireUser } from "@/server/guards";
import {
  addToList,
  createList,
  deleteList,
  removeFromList,
  updateList,
} from "@/server/reading-lists";
import { failure, type ActionResult } from "@/server/result";
import { expireAuthor } from "@/server/work-cache";

// Liste kimliği istemciden gelir, sahibi her zaman oturumdan alınır.

const INVALID = failure(400, "INVALID_INPUT");
const PATH = "/hesap/listeler";
const uuid = (value: unknown) => z.uuid().safeParse(value).data;

export async function createListAction(
  input: unknown,
): Promise<ActionResult & { id?: string }> {
  const user = await requireUser(PATH);
  const parsed = readingListSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const result = await createList(user.id, parsed.data);
  refresh();
  return result;
}

export async function updateListAction(
  listId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const id = uuid(listId);
  const parsed = readingListSchema.safeParse(input);
  if (!id || !parsed.success) return INVALID;
  const result = await updateList(user.id, id, parsed.data);
  refresh();
  return result;
}

export async function deleteListAction(listId: unknown): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const id = uuid(listId);
  if (!id) return INVALID;
  const result = await deleteList(user.id, id);
  refresh();
  return result;
}

export async function addToListAction(
  listId: unknown,
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const list = uuid(listId);
  const work = uuid(workId);
  if (!list || !work) return INVALID;
  const result = await addToList(user, list, work);
  refresh();
  return result;
}

export async function removeFromListAction(
  listId: unknown,
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser(PATH);
  const list = uuid(listId);
  const work = uuid(workId);
  if (!list || !work) return INVALID;
  const result = await removeFromList(user.id, list, work);
  refresh();
  return result;
}

export async function setShowActivityAction(
  value: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap");
  const show = z.boolean().safeParse(value);
  if (!show.success) return INVALID;
  await setShowActivity(user.id, show.data);
  refresh();
  expireAuthor(user.id);
  return { error: null };
}
