"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { chapterDetailsSchema } from "@/lib/validators/chapter";
import { reorderPagesSchema } from "@/lib/validators/chapter-page";
import { deletePage, reorderPages } from "@/server/chapter-pages";
import { saveChapterDetails } from "@/server/chapters";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import { expireWorks } from "@/server/work-cache";

const INVALID = failure(400, "INVALID_INPUT");

/** Yayındaki bölümde değişiklik okura da yansır. */
async function refresh(
  result: ActionResult,
  chapterId: string,
): Promise<ActionResult> {
  if (result.error) return result;
  revalidatePath("/studyo", "layout");
  await expireWorks({ chapters: { some: { id: chapterId } } });
  return result;
}

export async function reorderPagesAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const parsed = reorderPagesSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return refresh(
    await reorderPages(user.id, parsed.data),
    parsed.data.chapterId,
  );
}

export async function deletePageAction(
  chapterId: unknown,
  pageId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const ids = z.tuple([z.uuid(), z.uuid()]).safeParse([chapterId, pageId]);
  if (!ids.success) return INVALID;
  return refresh(await deletePage(user.id, ids.data[1]), ids.data[0]);
}

export async function saveChapterDetailsAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const parsed = chapterDetailsSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  return refresh(
    await saveChapterDetails(user.id, parsed.data),
    parsed.data.id,
  );
}
