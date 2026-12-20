import { randomUUID } from "node:crypto";
import { PageStatus, WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import {
  AUTHOR_QUOTA_BYTES,
  CHAPTER_MAX_BYTES,
  CHAPTER_MAX_PAGES,
  PENDING_PAGE_TTL,
  UPLOAD_URL_TTL,
} from "@/lib/page-limits";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { deleteObject, headObject, presignPut } from "@/lib/storage";
import type {
  CompletePageUploadsInput,
  RequestPageUploadsInput,
} from "@/lib/validators/chapter-page";
import { failure, type ActionResult } from "@/server/result";

const VISUAL: WorkType[] = [WorkType.WEBTOON, WorkType.MANHUA, WorkType.MANGA];
const NOT_FOUND = failure(404, "NOT_FOUND");
const CLEAN_BATCH = 500;

export type PageUpload = { id: string; position: number; url: string };

/**
 * Sayfa satırlarını açar ve her dosya için kısa ömürlü yükleme adresi verir.
 * Bekleyen yüklemeler de kotadan düşer: adres alıp dosya göndermemek kota
 * ayırmanın yolu olmasın. Gelmeyen dosyalar bir saat içinde temizlenir.
 */
export async function requestPageUploads(
  userId: string,
  { chapterId, files }: RequestPageUploadsInput,
): Promise<ActionResult & { uploads?: PageUpload[] }> {
  const limit = { window: 60 * 60, max: 60 };
  if (!(await consumeRateLimit(`page-upload:${userId}`, limit)).allowed) {
    return failure(429);
  }
  const incoming = files.reduce((total, { size }) => total + size, 0);

  const result = await db.$transaction(async (tx) => {
    // Yazarın yükleme istekleri sırayla yürür: iki istek birlikte kotayı aşamaz.
    await tx.user.update({
      where: { id: userId },
      data: { updatedAt: new Date() },
    });
    const chapter = await tx.chapter.findFirst({
      where: {
        id: chapterId,
        deletedAt: null,
        work: { authorId: userId, deletedAt: null, type: { in: VISUAL } },
      },
      select: { id: true },
    });
    if (!chapter) return NOT_FOUND;

    const inChapter = await tx.chapterPage.aggregate({
      where: { chapterId },
      _count: true,
      _sum: { bytes: true },
      _max: { position: true },
    });
    if (inChapter._count + files.length > CHAPTER_MAX_PAGES) {
      return failure(413, "TOO_MANY_PAGES");
    }
    if ((inChapter._sum.bytes ?? 0) + incoming > CHAPTER_MAX_BYTES) {
      return failure(413, "CHAPTER_TOO_LARGE");
    }
    const byAuthor = await tx.chapterPage.aggregate({
      where: { chapter: { work: { authorId: userId } } },
      _sum: { bytes: true },
    });
    if ((byAuthor._sum.bytes ?? 0) + incoming > AUTHOR_QUOTA_BYTES) {
      return failure(413, "QUOTA_EXCEEDED");
    }

    const start = inChapter._max.position ?? 0;
    const pages = await tx.chapterPage.createManyAndReturn({
      data: files.map(({ type, size }, index) => ({
        chapterId,
        position: start + index + 1,
        sourceKey: `yuklemeler/${userId}/${randomUUID()}`,
        contentType: type,
        bytes: size,
      })),
      select: {
        id: true,
        position: true,
        sourceKey: true,
        contentType: true,
        bytes: true,
      },
    });
    return { error: null, pages };
  });
  if (!("pages" in result)) return result;

  const uploads = await Promise.all(
    result.pages.map(async (page) => ({
      id: page.id,
      position: page.position,
      url: await presignPut(
        page.sourceKey,
        page.contentType,
        page.bytes,
        UPLOAD_URL_TTL,
      ),
    })),
  );
  return { error: null, uploads };
}

export type CompletedPage = {
  id: string;
  // MISSING: dosya henüz gelmedi, sonra yeniden sorulabilir.
  status: "UPLOADED" | "MISSING" | "REJECTED";
};

/**
 * Tarayıcı dosyaları gönderince çağrılır. Depodaki nesne beyanla tutmuyorsa
 * (boyut ya da tür) nesne de satır da silinir. İçeriğin gerçekten görsel
 * olduğunu worker denetler.
 */
export async function completePageUploads(
  userId: string,
  { chapterId, pageIds }: CompletePageUploadsInput,
): Promise<ActionResult & { pages?: CompletedPage[] }> {
  const found = await db.chapterPage.findMany({
    where: {
      id: { in: pageIds },
      chapterId,
      status: PageStatus.PENDING,
      chapter: { deletedAt: null, work: { authorId: userId, deletedAt: null } },
    },
    select: { id: true, sourceKey: true, contentType: true, bytes: true },
  });
  if (found.length === 0) return NOT_FOUND;

  const pages = await Promise.all(
    found.map(async (page): Promise<CompletedPage> => {
      const stored = await headObject(page.sourceKey);
      if (!stored) return { id: page.id, status: "MISSING" };
      if (
        stored.bytes !== page.bytes ||
        stored.contentType !== page.contentType
      ) {
        await deleteObject(page.sourceKey);
        await db.chapterPage.deleteMany({
          where: { id: page.id, status: PageStatus.PENDING },
        });
        log.warn("page.upload_rejected", { pageId: page.id });
        return { id: page.id, status: "REJECTED" };
      }
      // Temizlik işi aynı anda silmiş olabilir.
      const { count } = await db.chapterPage.updateMany({
        where: { id: page.id, status: PageStatus.PENDING },
        data: { status: PageStatus.UPLOADED },
      });
      return { id: page.id, status: count === 1 ? "UPLOADED" : "MISSING" };
    }),
  );
  return { error: null, pages };
}

/** Dosyası hiç gelmeyen sayfaları ve yarım kalmış nesneleri siler. */
export async function cleanPendingPages(now: Date): Promise<number> {
  const before = new Date(now.getTime() - PENDING_PAGE_TTL * 1000);
  const stale = await db.chapterPage.findMany({
    where: { status: PageStatus.PENDING, createdAt: { lt: before } },
    orderBy: { createdAt: "asc" },
    take: CLEAN_BATCH,
    select: { id: true, sourceKey: true },
  });
  const removed: string[] = [];
  for (const page of stale) {
    try {
      await deleteObject(page.sourceKey);
      removed.push(page.id);
    } catch (error) {
      // Satır kalır, bir sonraki turda yeniden denenir.
      log.error("page.clean_failed", { pageId: page.id, error });
    }
  }
  const { count } = await db.chapterPage.deleteMany({
    where: { id: { in: removed }, status: PageStatus.PENDING },
  });
  return count;
}
