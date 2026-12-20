import { requestPageUploadsSchema } from "@/lib/validators/chapter-page";
import { userRoute } from "@/server/api";
import { requestPageUploads } from "@/server/chapter-pages";

/** Görsel bölüm için yükleme adresleri. Dosyalar bu sunucudan geçmez. */
export const POST = userRoute(requestPageUploadsSchema, (user, body) =>
  requestPageUploads(user.id, body),
);
