import { saveChapterSchema } from "@/lib/validators/chapter";
import { userRoute } from "@/server/api";
import { saveChapter } from "@/server/chapters";

/** Otomatik kayıt. Sunucu işlemi değil, çünkü onlar sayfayı da yeniler. */
export const PUT = userRoute(
  saveChapterSchema,
  (user, body) => saveChapter(user.id, body),
  { maxBytes: 2_000_000 },
);
