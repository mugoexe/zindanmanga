import { saveChapterSchema } from "@/lib/validators/chapter";
import { userRoute } from "@/server/api";
import { saveChapter } from "@/server/chapters";
import { expireWorks } from "@/server/work-cache";

/** Otomatik kayıt. Sunucu işlemi değil, çünkü onlar sayfayı da yeniler. */
export const PUT = userRoute(
  saveChapterSchema,
  async (user, body) => {
    const result = await saveChapter(user.id, body);
    if (!result.error) {
      // Taslak bölüm okurun gördüğü hiçbir şeyi değiştirmez.
      await expireWorks({
        chapters: { some: { id: body.id, status: "PUBLISHED" } },
      });
    }
    return result;
  },
  { maxBytes: 2_000_000 },
);
