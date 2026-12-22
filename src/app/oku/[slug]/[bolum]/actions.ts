"use server";

import { consumeRateLimit } from "@/lib/security/rate-limit";
import { chapterUnlockSchema } from "@/lib/validators/wallet";
import { unlockChapter } from "@/server/chapter-unlocks";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";

export async function unlockChapterAction(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/hesap/cuzdan");
  const parsed = chapterUnlockSchema.safeParse(input);
  if (!parsed.success) return failure(400, "INVALID_INPUT");
  const limit = { window: 60, max: 30 };
  if (!(await consumeRateLimit(`unlock:${user.id}`, limit)).allowed) {
    return failure(429, "TOO_MANY_REQUESTS");
  }
  return unlockChapter(user, parsed.data);
}
