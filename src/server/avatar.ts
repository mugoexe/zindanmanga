import { randomUUID } from "node:crypto";
import { AVATAR_MAX_BYTES, toAvatar } from "@/lib/avatar-image";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { deleteObject, putObject } from "@/lib/storage";
import { failure, success, type ActionResult } from "@/server/result";

const URL_PREFIX = "/api/avatars/";

export function avatarKey(file: string): string {
  return `avatars/${file}`;
}

async function replaceImage(
  userId: string,
  image: string | null,
): Promise<void> {
  const previous = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { image: true },
  });
  await db.user.update({ where: { id: userId }, data: { image } });

  if (previous.image?.startsWith(URL_PREFIX)) {
    // Eski dosya silinemezse kullanıcının işlemi yine de tamamdır.
    await deleteObject(
      avatarKey(previous.image.slice(URL_PREFIX.length)),
    ).catch((error: unknown) => log.error("avatar.delete_failed", { error }));
  }
}

export async function setAvatar(
  userId: string,
  file: File,
): Promise<ActionResult> {
  if (file.size > AVATAR_MAX_BYTES) return failure(413, "IMAGE_TOO_LARGE");
  const limit = { window: 60 * 60, max: 20 };
  if (!(await consumeRateLimit(`avatar:${userId}`, limit)).allowed) {
    return failure(429);
  }

  const avatar = await toAvatar(new Uint8Array(await file.arrayBuffer()));
  if (!avatar) return failure(400, "INVALID_IMAGE");

  // Her yüklemede yeni ad: adres değişince önbellek kendiliğinden yenilenir.
  const name = `${randomUUID()}.webp`;
  await putObject(avatarKey(name), avatar, "image/webp");
  await replaceImage(userId, URL_PREFIX + name);
  return success;
}

export async function removeAvatar(userId: string): Promise<ActionResult> {
  await replaceImage(userId, null);
  return success;
}
