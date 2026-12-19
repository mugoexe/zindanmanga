import { ChapterStatus } from "@/generated/prisma/enums";

// Okura açık bölüm: yayında, yazarınca silinmemiş, moderasyonca kaldırılmamış.
// Bölümü okura gösteren her sorgu bunu kullanır.
export const publicChapter = {
  status: ChapterStatus.PUBLISHED,
  deletedAt: null,
  hiddenAt: null,
};
