import { ChapterStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";

/** Yazarın kendi sayıları. `workId` verilirse yalnızca o eserinki. */
export async function getStudioStats(userId: string, workId?: string) {
  const work = {
    authorId: userId,
    deletedAt: null,
    ...(workId && { id: workId }),
  };
  const [works, chapters, views, readers] = await Promise.all([
    db.work.count({ where: work }),
    db.chapter.count({
      where: { work, status: ChapterStatus.PUBLISHED, deletedAt: null },
    }),
    db.chapterView.aggregate({ where: { work }, _sum: { count: true } }),
    // Yazarın kendi eklediği sayılmaz.
    db.libraryItem.count({ where: { work, userId: { not: userId } } }),
  ]);
  return { works, chapters, views: views._sum.count ?? 0, readers };
}
