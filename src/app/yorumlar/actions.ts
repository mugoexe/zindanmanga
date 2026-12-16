"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { commentSchema, commentTargetSchema } from "@/lib/validators/comment";
import {
  addComment,
  deleteComment,
  editComment,
  setCommentLike,
} from "@/server/comments";
import { requireUser } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";

const INVALID = failure(400, "INVALID_INPUT");

export async function addCommentAction(
  target: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const place = commentTargetSchema.safeParse(target);
  const values = commentSchema.safeParse(input);
  if (!place.success || !values.success) return INVALID;
  const result = await addComment(user, place.data, values.data);
  refresh();
  return result;
}

export async function editCommentAction(
  commentId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const id = z.uuid().safeParse(commentId);
  const values = commentSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  const result = await editComment(user, id.data, values.data);
  refresh();
  return result;
}

export async function deleteCommentAction(
  commentId: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const id = z.uuid().safeParse(commentId);
  if (!id.success) return INVALID;
  const result = await deleteComment(user.id, id.data);
  refresh();
  return result;
}

export async function likeCommentAction(
  commentId: unknown,
  isLiked: unknown,
): Promise<ActionResult> {
  const user = await requireUser("/");
  const id = z.uuid().safeParse(commentId);
  const value = z.boolean().safeParse(isLiked);
  if (!id.success || !value.success) return INVALID;
  const result = await setCommentLike(user, id.data, value.data);
  refresh();
  return result;
}
