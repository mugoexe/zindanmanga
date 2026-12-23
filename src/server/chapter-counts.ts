import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/**
 * Sayfadaki eserlerin bölüm sayıları, tek sorguda. Prisma'nın ilişki
 * `_count` alanı bütün bölüm tablosunu gruplayıp sayıyordu; bu yalnızca
 * verilen eserlerin bölümlerini (workId dizini üstünden) okur.
 */
export async function countChapters(
  workIds: string[],
  where: Prisma.ChapterWhereInput,
): Promise<Map<string, number>> {
  if (workIds.length === 0) return new Map();
  const rows = await db.chapter.groupBy({
    by: ["workId"],
    where: { ...where, workId: { in: workIds } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.workId, row._count._all]));
}
