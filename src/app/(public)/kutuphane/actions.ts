"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/guards";
import { addToLibrary, removeFromLibrary } from "@/server/library";
import { failure, type ActionResult } from "@/server/result";

const INVALID = failure(400, "INVALID_INPUT");

export async function addToLibraryAction(
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/kutuphane");
  const id = z.uuid().safeParse(workId).data;
  if (!id) return INVALID;
  const result = await addToLibrary(user, id);
  refresh();
  return result;
}

export async function removeFromLibraryAction(
  workId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/kutuphane");
  const id = z.uuid().safeParse(workId).data;
  if (!id) return INVALID;
  const result = await removeFromLibrary(user.id, id);
  refresh();
  return result;
}
