import { revalidateTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

// Herkese açık eser verisinin önbellek etiketleri. Yayınlanmış eserin adresi
// hiç değişmez, bu yüzden etiket adresten üretilir: "yok" cevabı da tazelenir.
export const workTag = (slug: string) => `work:${slug}`;
export const authorTag = (userId: string) => `author:${userId}`;
/** Yazar sayfasındaki eser listesi. */
export const authorWorksTag = (userId: string) => `author-works:${userId}`;

/** Eserin puan ortalaması. */
export const ratingTag = (workId: string) => `rating:${workId}`;

/** Ana sayfadaki raflar. */
export const SHELVES_TAG = "shelves";

// Sıradaki istek eski veriyi görmez: kaldırılan içerik hemen kaybolmalı.
const NOW = { expire: 0 };

/** Uyan eserlerin sayfalarını tazeler. Yalnızca sunucu işlemi ve API ucunda. */
export async function expireWorks(where: Prisma.WorkWhereInput): Promise<void> {
  const works = await db.work.findMany({
    where,
    select: { slug: true, authorId: true },
  });
  for (const { slug } of works) revalidateTag(workTag(slug), NOW);
  for (const authorId of new Set(works.map((work) => work.authorId))) {
    revalidateTag(authorWorksTag(authorId), NOW);
  }
  expireShelves();
}

/** Yazarın adı, görseli veya hesabı değişince bütün eser sayfaları. */
export function expireAuthor(userId: string): void {
  revalidateTag(authorTag(userId), NOW);
  expireShelves();
}

export function expireShelves(): void {
  revalidateTag(SHELVES_TAG, NOW);
}

export function expireRating(workId: string): void {
  revalidateTag(ratingTag(workId), NOW);
}
