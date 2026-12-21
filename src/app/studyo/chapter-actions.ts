"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ChapterStatus } from "@/generated/prisma/enums";
import {
  CHAPTER_TITLE_MAX,
  chapterLockSchema,
  chapterStatusSchema,
} from "@/lib/validators/chapter";
import { stripHidden } from "@/lib/validators/text";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { IMPORT_MAX_BYTES, readChapterFile } from "@/server/chapter-import";
import {
  createChapter,
  deleteChapter,
  moveChapter,
  restoreVersion,
  setChapterLock,
  setChapterStatus,
} from "@/server/chapters";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";
import { expireWorks } from "@/server/work-cache";

const INVALID = failure(400, "INVALID_INPUT");
const idSchema = z.uuid();

type Created = ActionResult & { chapterId?: string };

/** Stüdyoyu ve verilirse bölümün eserinin herkese açık sayfasını tazeler. */
async function refresh<T extends ActionResult>(
  result: T,
  chapterId?: string,
): Promise<T> {
  if (result.error) return result;
  revalidatePath("/studyo", "layout");
  if (chapterId) await expireWorks({ chapters: { some: { id: chapterId } } });
  return result;
}

export async function createChapterAction(workId: unknown): Promise<Created> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  if (!id.success) return INVALID;
  return refresh(await createChapter(user.id, id.data));
}

export async function importChapterAction(
  workId: unknown,
  data: FormData,
): Promise<Created> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(workId);
  const file = z.instanceof(File).safeParse(data.get("file"));
  if (!id.success || !file.success) return INVALID;
  const { name, size } = file.data;
  if (size > IMPORT_MAX_BYTES) return failure(413, "FILE_TOO_LARGE");

  const limit = { window: 60 * 60, max: 100 };
  if (!(await consumeRateLimit(`import:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const bytes = Buffer.from(await file.data.arrayBuffer());
  const content = await readChapterFile(name, bytes);
  if (!content) return failure(400, "INVALID_FILE");
  const title = stripHidden(name.replace(/\.[a-z]+$/i, ""))
    .trim()
    .slice(0, CHAPTER_TITLE_MAX);
  return refresh(await createChapter(user.id, id.data, { title, content }));
}

export async function setChapterStatusAction(
  chapterId: unknown,
  input: unknown,
): Promise<ActionResult & { status?: ChapterStatus }> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(chapterId);
  const parsed = chapterStatusSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  return refresh(
    await setChapterStatus(user.id, id.data, parsed.data),
    id.data,
  );
}

export async function setChapterLockAction(
  chapterId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(chapterId);
  const parsed = chapterLockSchema.safeParse(input);
  if (!id.success || !parsed.success) return INVALID;
  return refresh(await setChapterLock(user.id, id.data, parsed.data), id.data);
}

export async function moveChapterAction(
  chapterId: unknown,
  direction: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(chapterId);
  const parsed = z.enum(["up", "down"]).safeParse(direction);
  if (!id.success || !parsed.success) return INVALID;
  return refresh(await moveChapter(user.id, id.data, parsed.data), id.data);
}

export async function deleteChapterAction(
  chapterId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(chapterId);
  if (!id.success) return INVALID;
  return refresh(await deleteChapter(user.id, id.data), id.data);
}

export async function restoreVersionAction(
  chapterId: unknown,
  versionId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/studyo");
  const id = idSchema.safeParse(chapterId);
  const version = idSchema.safeParse(versionId);
  if (!id.success || !version.success) return INVALID;
  return refresh(await restoreVersion(user.id, id.data, version.data), id.data);
}
