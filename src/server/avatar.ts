import { db } from "@/lib/db";
import { AVATAR_SIZE } from "@/lib/images";
import { discardImage, storeImage } from "@/server/images";
import { success, type ActionResult } from "@/server/result";

const URL_PREFIX = "/api/avatars/";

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
    await discardImage("avatars", previous.image.slice(URL_PREFIX.length));
  }
}

export async function setAvatar(
  userId: string,
  file: File,
): Promise<ActionResult> {
  const { name, error } = await storeImage(
    "avatars",
    userId,
    file,
    AVATAR_SIZE,
  );
  if (!name) return { error };
  await replaceImage(userId, URL_PREFIX + name);
  return success;
}

export async function removeAvatar(userId: string): Promise<ActionResult> {
  await replaceImage(userId, null);
  return success;
}
