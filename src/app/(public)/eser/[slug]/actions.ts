"use server";

import { z } from "zod";
import { birthDateSchema } from "@/lib/validators/reading";
import { requireUser } from "@/server/guards";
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
