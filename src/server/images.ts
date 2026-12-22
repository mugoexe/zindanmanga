import { randomUUID } from "node:crypto";
import { IMAGE_MAX_BYTES, toWebp } from "@/lib/images";
import { log } from "@/lib/log";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { deleteObject, getObject, putObject } from "@/lib/storage";
import { failure, type ActionResult } from "@/server/result";

type Folder = "avatars" | "covers" | "products";

const FILE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;

/**
 * Yüklenen görseli doğrular, küçültür ve saklar. Her yüklemede yeni ad verilir:
 * adres değişince önbellek kendiliğinden yenilenir.
 */
export async function storeImage(
  folder: Folder,
  userId: string,
  file: File,
  size: { width: number; height: number },
): Promise<{ name: string; error: null } | (ActionResult & { name: null })> {
  if (file.size > IMAGE_MAX_BYTES) {
    return { name: null, ...failure(413, "IMAGE_TOO_LARGE") };
  }
  const limit = { window: 60 * 60, max: 20 };
  if (!(await consumeRateLimit(`${folder}:${userId}`, limit)).allowed) {
    return { name: null, ...failure(429) };
  }
  const image = await toWebp(new Uint8Array(await file.arrayBuffer()), size);
  if (!image) return { name: null, ...failure(400, "INVALID_IMAGE") };

  const name = `${randomUUID()}.webp`;
  await putObject(`${folder}/${name}`, image, "image/webp");
  return { name, error: null };
}

/** Dosya silinemezse kullanıcının işlemi yine de tamamdır. */
export async function discardImage(
  folder: Folder,
  name: string,
): Promise<void> {
  await deleteObject(`${folder}/${name}`).catch((error: unknown) =>
    log.error("image.delete_failed", { folder, error }),
  );
}

export async function serveImage(
  folder: Folder,
  file: string,
): Promise<Response> {
  // Depodaki başka dosyalara bu adresten ulaşılamaz.
  const body = FILE.test(file) ? await getObject(`${folder}/${file}`) : null;
  if (!body) return new Response(null, { status: 404 });

  return new Response(body, {
    headers: {
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      // Her görselin adı tek seferlik, içerik hiç değişmez.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
