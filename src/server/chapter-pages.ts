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
import {
  pageSegmentsSchema,
  resolveSegments,
  type PageSegments,
} from "@/lib/page-segments";
import { headObject, presignGet, presignPut } from "@/lib/storage";
import type {
  CompletePageUploadsInput,
  ReorderPagesInput,
  RequestPageUploadsInput,
} from "@/lib/validators/chapter-page";
import { failure, success, type ActionResult } from "@/server/result";

const VISUAL: WorkType[] = [WorkType.WEBTOON, WorkType.MANHUA, WorkType.MANGA];
const NOT_FOUND = failure(404, "NOT_FOUND");
// Konumlar iki adımda yazılır: tek adımda benzersizlik bir an çakışırdı.
const POSITION_OFFSET = 1_000_000;

const ownChapter = (userId: string) => ({
  deletedAt: null,
  work: { authorId: userId, deletedAt: null },
});

export type StudioPage = {
  id: string;
  position: number;
  status: PageStatus;
  error: string | null;
  width: number | null;
  height: number | null;
  /** Yalnızca hazır sayfada; adresler kısa ömürlü imzalı. */
  segments: PageSegments | null;
};

/**
 * Yazarın bölüm sayfaları, sırasıyla. Yüklemesi sürenler (PENDING) yazarın
 * tarayıcısında izlenir, burada gösterilmez. Bölüm yazarın değilse null.
 */
export async function listOwnPages(
  userId: string,
  chapterId: string,
): Promise<StudioPage[] | null> {
  const chapter = await db.chapter.findFirst({
    where: { id: chapterId, ...ownChapter(userId) },
    select: {
      pages: {
        where: { status: { not: PageStatus.PENDING } },
        orderBy: { position: "asc" },
        select: {
          id: true,
          position: true,
          status: true,
          error: true,
          width: true,
          height: true,
          segments: true,
        },
      },
    },
  });
  if (!chapter) return null;
  const now = Date.now();
  return Promise.all(
    chapter.pages.map(async ({ segments, ...page }) => {
      const parsed =
        page.status === PageStatus.READY
          ? pageSegmentsSchema.safeParse(segments).data
          : undefined;
      return {
        ...page,
        segments: parsed
          ? await resolveSegments(parsed, (key) => presignGet(key, now))
          : null,
      };
    }),
  );
}

/**
 * Sayfaları verilen sıraya dizer. Liste, bölümün yüklenmiş sayfalarının
 * tamamı olmalı; yüklemesi süren sayfalar sona kalır.
 */
export async function reorderPages(
  userId: string,
  { chapterId, pageIds }: ReorderPagesInput,
): Promise<ActionResult> {
  return db.$transaction(async (tx) => {
    // Yükleme isteğiyle aynı kilit: yeni sayfanın konumu bu arada hesaplanmaz.
    await tx.user.update({
      where: { id: userId },
      data: { updatedAt: new Date() },
    });
    const chapter = await tx.chapter.findFirst({
      where: { id: chapterId, ...ownChapter(userId) },
      select: {
        pages: {
          orderBy: { position: "asc" },
          select: { id: true, status: true },
        },
      },
    });
    if (!chapter) return NOT_FOUND;
    const placed = chapter.pages.filter(
      ({ status }) => status !== PageStatus.PENDING,
    );
    const known = new Set(placed.map(({ id }) => id));
    if (
      new Set(pageIds).size !== pageIds.length ||
      pageIds.length !== placed.length ||
      pageIds.some((id) => !known.has(id))
    ) {
      // Liste eskimiş: bu arada sayfa eklenmiş ya da silinmiş.
      return failure(409, "PAGES_CHANGED");
    }
    const pending = chapter.pages
      .filter(({ status }) => status === PageStatus.PENDING)
      .map(({ id }) => id);

    await tx.chapterPage.updateMany({
      where: { chapterId },
      data: { position: { increment: POSITION_OFFSET } },
    });
    for (const [index, id] of [...pageIds, ...pending].entries()) {
      await tx.chapterPage.update({
        where: { id },
        data: { position: index + 1 },
      });
    }
    return success;
  });
}

/** Dosyaları satır silinince tetikleyici silinecekler listesine yazar. */
export async function deletePage(
  userId: string,
  pageId: string,
): Promise<ActionResult> {
  const { count } = await db.chapterPage.deleteMany({
    where: { id: pageId, chapter: ownChapter(userId) },
  });
  return count === 1 ? success : NOT_FOUND;
}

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
        // Dosyayı satır silinince tetikleyici silinecekler listesine yazar.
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

/**
 * Dosyası hiç gelmeyen sayfaları siler. Yarım kalmış nesneleri tetikleyici
 * silinecekler listesine yazar, worker depodan kaldırır.
 */
export async function cleanPendingPages(now: Date): Promise<number> {
  const before = new Date(now.getTime() - PENDING_PAGE_TTL * 1000);
  const { count } = await db.chapterPage.deleteMany({
    where: { status: PageStatus.PENDING, createdAt: { lt: before } },
  });
  return count;
}
