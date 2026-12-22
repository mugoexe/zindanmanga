import type { Prisma } from "@/generated/prisma/client";
import {
  ChapterStatus,
  ModerationKind,
  NotificationType,
  PageStatus,
  Role,
  UserStatus,
  WorkType,
} from "@/generated/prisma/enums";
import {
  cleanDocument,
  countWords,
  documentText,
  emptyDocument,
  type ChapterDocument,
} from "@/lib/chapter-document";
import { db } from "@/lib/db";
import { readyPages } from "@/lib/page-segments";
import { log } from "@/lib/log";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type {
  ChapterDetailsInput,
  ChapterLockInput,
  ChapterStatusInput,
  SaveChapterInput,
} from "@/lib/validators/chapter";
import { refreshListings } from "@/server/listings";
import { canModerate, STAFF } from "@/server/moderation-rules";
import { getSettings } from "@/server/settings";
import { expireWorks } from "@/server/work-cache";
import { failure, success, type ActionResult } from "@/server/result";

// Yazarın kendi bölümleri. Her sorguda sahiplik koşulu (own) vardır.

type Tx = Prisma.TransactionClient;

const PAGE_SIZE = 50;
const VERSIONS_MAX = 50;
const VERSION_INTERVAL = 10 * 60 * 1000;
// Numaralar benzersizdir. Kaydırırken geçici olarak buraya taşınırlar.
const NUMBER_OFFSET = 1_000_000;
const NOT_FOUND = failure(404, "NOT_FOUND");

const ownWork = (userId: string, workId: string) => ({
  id: workId,
  authorId: userId,
  deletedAt: null,
});

const own = (userId: string, chapterId: string) => ({
  id: chapterId,
  deletedAt: null,
  work: { authorId: userId, deletedAt: null },
});

/**
 * Eser satırını işlem bitene dek kilitler: numara ve yayın durumu değiştiren
 * işlemler aynı eserde sırayla yürür. Eser kullanıcının değilse false döner.
 */
async function lockWork(
  tx: Tx,
  userId: string,
  workId: string,
): Promise<boolean> {
  const { count } = await tx.work.updateMany({
    where: ownWork(userId, workId),
    data: { updatedAt: new Date() },
  });
  return count === 1;
}

/** Bölümü bulur ve eserini kilitler, sonra bölümün güncel hâlini okur. */
async function lockChapter(tx: Tx, userId: string, chapterId: string) {
  const where = own(userId, chapterId);
  const found = await tx.chapter.findFirst({
    where,
    select: { workId: true },
  });
  if (!found || !(await lockWork(tx, userId, found.workId))) return null;
  return tx.chapter.findFirst({ where });
}

/** Ayar açıksa, hiç bölümü yayımlanmamış ekip dışı yazar onaydan geçer. */
/**
 * Bölüm yayına girebilir mi? Metin bölümü boş olmamalı; görsel bölümün en az
 * bir sayfası olmalı ve sayfaların hepsi işlenmiş olmalı. Engel yoksa null.
 */
async function publishBlocker(
  tx: Tx,
  chapter: { id: string; workId: string; wordCount: number },
): Promise<string | null> {
  const work = await tx.work.findUnique({
    where: { id: chapter.workId },
    select: { type: true },
  });
  if (work?.type === WorkType.NOVEL || !work) {
    return chapter.wordCount === 0 ? "CHAPTER_EMPTY" : null;
  }
  const [total, ready] = await Promise.all([
    tx.chapterPage.count({ where: { chapterId: chapter.id } }),
    tx.chapterPage.count({
      where: { chapterId: chapter.id, status: PageStatus.READY },
    }),
  ]);
  if (total === 0) return "NO_PAGES";
  return ready === total ? null : "PAGES_NOT_READY";
}

async function needsReview(tx: Tx, userId: string): Promise<boolean> {
  if (!(await getSettings()).firstChapterReview) return false;
  const [user, published] = await Promise.all([
    tx.user.findUnique({ where: { id: userId }, select: { role: true } }),
    tx.chapter.count({
      where: { publishedAt: { not: null }, work: { authorId: userId } },
    }),
  ]);
  return published === 0 && !STAFF.includes(user?.role ?? Role.READER);
}

/** Yayında bölümü olan eser yayındadır, kalmayınca taslağa döner. */
async function syncWorkStatus(tx: Tx, workId: string): Promise<void> {
  const [published, work] = await Promise.all([
    tx.chapter.count({
      where: { workId, status: ChapterStatus.PUBLISHED, deletedAt: null },
    }),
    tx.work.findUniqueOrThrow({
      where: { id: workId },
      select: { publishedAt: true },
    }),
  ]);
  await tx.work.update({
    where: { id: workId },
    data: published
      ? { status: "PUBLISHED", publishedAt: work.publishedAt ?? new Date() }
      : { status: "DRAFT" },
  });
}

/** En yeni bölüm üstte. */
export async function listOwnChapters(
  userId: string,
  workId: string,
  before?: number,
) {
  const chapters = await db.chapter.findMany({
    where: {
      deletedAt: null,
      work: ownWork(userId, workId),
      ...(before && { number: { lt: before } }),
    },
    orderBy: { number: "desc" },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      publishAt: true,
      wordCount: true,
      _count: { select: { pages: true } },
    },
  });
  const items = chapters
    .slice(0, PAGE_SIZE)
    .map(({ _count, ...chapter }) => ({ ...chapter, pageCount: _count.pages }));
  return {
    items,
    next: chapters.length > PAGE_SIZE ? items.at(-1)?.number : undefined,
  };
}

export async function getOwnChapter(userId: string, chapterId: string) {
  const chapter = await db.chapter.findFirst({
    where: own(userId, chapterId),
    include: {
      text: { select: { content: true, revision: true } },
      work: { select: { title: true, type: true } },
    },
  });
  if (!chapter) return null;
  const { text, ...rest } = chapter;
  return {
    ...rest,
    content: cleanDocument(text?.content) ?? emptyDocument(),
    revision: text?.revision ?? 1,
  };
}

export async function createChapter(
  userId: string,
  workId: string,
  { title = "", content = emptyDocument() } = {},
): Promise<ActionResult & { chapterId?: string }> {
  const limit = { window: 24 * 60 * 60, max: 500 };
  if (!(await consumeRateLimit(`chapter:${userId}`, limit)).allowed) {
    return failure(429);
  }
  return db.$transaction(async (tx) => {
    if (!(await lockWork(tx, userId, workId))) return NOT_FOUND;
    const last = await tx.chapter.findFirst({
      where: { workId, deletedAt: null },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const chapter = await tx.chapter.create({
      data: {
        workId,
        number: (last?.number ?? 0) + 1,
        title,
        wordCount: countWords(documentText(content)),
        text: { create: { content } },
      },
      select: { id: true },
    });
    return { error: null, chapterId: chapter.id };
  });
}

async function addVersion(
  tx: Tx,
  chapterId: string,
  content: ChapterDocument,
): Promise<void> {
  const wordCount = countWords(documentText(content));
  if (wordCount === 0) return;
  await tx.chapterVersion.create({ data: { chapterId, content, wordCount } });
  const old = await tx.chapterVersion.findMany({
    where: { chapterId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: VERSIONS_MAX,
    select: { id: true },
  });
  if (old.length > 0) {
    await tx.chapterVersion.deleteMany({
      where: { id: { in: old.map(({ id }) => id) } },
    });
  }
}

/**
 * Otomatik kayıt. Metnin önceki hâli en çok 10 dakikada bir sürüm olarak
 * saklanır; başka sekmenin metni ezilecekse her zaman saklanır.
 */
export async function saveChapter(
  userId: string,
  { id, revision, overwrite, title, authorNote, content }: SaveChapterInput,
): Promise<ActionResult & { revision?: number }> {
  const limit = { window: 60, max: 200 };
  if (!(await consumeRateLimit(`chapter-save:${userId}`, limit)).allowed) {
    return failure(429);
  }
  return db.$transaction(async (tx) => {
    const chapter = await tx.chapter.findFirst({
      where: own(userId, id),
      select: {
        workId: true,
        text: { select: { content: true, revision: true } },
        versions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    });
    if (!chapter?.text) return NOT_FOUND;
    const { text } = chapter;
    const conflict = failure(409, "CONFLICT");
    if (!overwrite && text.revision !== revision) return conflict;

    // Aynı anda gelen ikinci kayıt burada bekler ve satır bulamaz.
    const { count } = await tx.chapterText.updateMany({
      where: { chapterId: id, revision: text.revision },
      data: { content, revision: { increment: 1 } },
    });
    if (count === 0) return conflict;

    const previous = cleanDocument(text.content);
    const lastVersion = chapter.versions[0]?.createdAt.getTime() ?? 0;
    if (
      previous &&
      JSON.stringify(previous) !== JSON.stringify(content) &&
      (overwrite || Date.now() - lastVersion > VERSION_INTERVAL)
    ) {
      await addVersion(tx, id, previous);
    }
    const wordCount = countWords(documentText(content));
    await tx.chapter.update({
      where: { id },
      data: { title, authorNote: authorNote || null, wordCount },
    });
    await tx.work.update({
      where: { id: chapter.workId },
      data: { updatedAt: new Date() },
    });
    return { error: null, revision: text.revision + 1 };
  });
}

/** Görsel bölümün başlığı ve yazar notu (metin bölümünde otomatik kayıt). */
export async function saveChapterDetails(
  userId: string,
  { id, title, authorNote }: ChapterDetailsInput,
): Promise<ActionResult> {
  const { count } = await db.chapter.updateMany({
    where: own(userId, id),
    data: { title, authorNote: authorNote || null },
  });
  return count === 1 ? success : NOT_FOUND;
}

/**
 * Kilit ve jeton fiyatı: yalnızca yazar, silinmemiş bölümünde. Daha önce
 * jetonla açan okurların erişimi değişmez.
 */
export async function setChapterLock(
  userId: string,
  chapterId: string,
  { unlockAt, unlockPrice }: ChapterLockInput,
): Promise<ActionResult> {
  const { count } = await db.chapter.updateMany({
    where: own(userId, chapterId),
    data: { unlockAt, unlockPrice },
  });
  return count === 1 ? success : NOT_FOUND;
}

export async function setChapterStatus(
  userId: string,
  chapterId: string,
  input: ChapterStatusInput,
): Promise<ActionResult & { status?: ChapterStatus }> {
  let workId: string | undefined;
  const result = await db.$transaction(async (tx) => {
    const chapter = await lockChapter(tx, userId, chapterId);
    if (!chapter) return NOT_FOUND;
    if (input.status !== "DRAFT") {
      const blocker = await publishBlocker(tx, chapter);
      if (blocker) return failure(409, blocker);
    }
    // Yayındaki bölüm zamanlanırsa okurun önünden kaybolurdu.
    if (input.status === "SCHEDULED" && chapter.status === "PUBLISHED") {
      return failure(409, "ALREADY_PUBLISHED");
    }
    // Yeni yazarın ilk bölümü önce moderatöre gider; zamanlama da beklemez.
    const goesLive =
      input.status !== "DRAFT" && chapter.status !== ChapterStatus.PUBLISHED;
    if (goesLive && (await needsReview(tx, userId))) {
      await tx.chapter.update({
        where: { id: chapterId },
        data: { status: ChapterStatus.PENDING_REVIEW, publishAt: null },
      });
      return { error: null, status: ChapterStatus.PENDING_REVIEW };
    }
    await tx.chapter.update({
      where: { id: chapterId },
      data: {
        status: input.status,
        publishAt: input.status === "SCHEDULED" ? input.publishAt : null,
        // Geri çekilip yeniden yayımlanan bölüm "yeni" sayılmaz.
        ...(input.status === "PUBLISHED" && {
          publishedAt: chapter.publishedAt ?? new Date(),
        }),
      },
    });
    workId = chapter.workId;
    await syncWorkStatus(tx, workId);
    return success;
  });
  if (workId) await refreshListings([workId]);
  return result;
}

/**
 * Zamanı gelen bölümleri yayımlar, her bölüm için eserinin kimliğini döner.
 * Worker sürekli çağırır, yinelenebilir.
 */
export async function publishDueChapters(): Promise<string[]> {
  const now = new Date();
  const isDue = {
    status: ChapterStatus.SCHEDULED,
    publishAt: { lte: now },
    deletedAt: null,
    work: {
      deletedAt: null,
      author: { status: UserStatus.ACTIVE, deletedAt: null },
    },
  };
  const due = await db.chapter.findMany({
    where: isDue,
    orderBy: { publishAt: "asc" },
    take: 200,
    select: { id: true, work: { select: { id: true, authorId: true } } },
  });

  const published: string[] = [];
  for (const { id, work } of due) {
    try {
      const done = await db.$transaction(async (tx) => {
        if (!(await lockWork(tx, work.authorId, work.id))) return false;
        // Yazar bu arada iptal etmiş veya ertelemiş olabilir.
        const chapter = await tx.chapter.findFirst({ where: { id, ...isDue } });
        if (!chapter) return false;
        // Sayfası işlenmemiş bölüm zamanında kalır, hazır olunca yayımlanır.
        const blocker = await publishBlocker(tx, chapter);
        if (blocker) {
          log.warn("chapter.publish_blocked", { chapterId: id, blocker });
          return false;
        }
        await tx.chapter.update({
          where: { id },
          data: {
            status: ChapterStatus.PUBLISHED,
            publishAt: null,
            publishedAt: chapter.publishedAt ?? chapter.publishAt,
          },
        });
        await syncWorkStatus(tx, work.id);
        return true;
      });
      if (done) published.push(work.id);
    } catch (error) {
      // Biri hata verirse diğerleri beklemesin, sonraki turda yeniden denenir.
      log.error("chapter.publish_failed", { chapterId: id, error });
    }
  }
  await refreshListings(published);
  return published;
}

export async function moveChapter(
  userId: string,
  chapterId: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  return db.$transaction(async (tx) => {
    const chapter = await lockChapter(tx, userId, chapterId);
    if (!chapter) return NOT_FOUND;
    const { workId, number } = chapter;
    const isUp = direction === "up";
    const other = await tx.chapter.findFirst({
      where: {
        workId,
        deletedAt: null,
        number: isUp ? { gt: number } : { lt: number },
      },
      orderBy: { number: isUp ? "asc" : "desc" },
      select: { id: true, number: true },
    });
    if (!other) return success;
    const steps = [
      { id: chapterId, number: number + NUMBER_OFFSET },
      { id: other.id, number },
      { id: chapterId, number: other.number },
    ];
    for (const step of steps) {
      await tx.chapter.update({
        where: { id: step.id },
        data: { number: step.number },
      });
    }
    return success;
  });
}

/** Yumuşak silme. Sonraki bölümlerin numarası bir azalır. */
export async function deleteChapter(
  userId: string,
  chapterId: string,
): Promise<ActionResult> {
  let workId: string | undefined;
  const result = await db.$transaction(async (tx) => {
    const chapter = await lockChapter(tx, userId, chapterId);
    if (!chapter) return NOT_FOUND;
    const { number } = chapter;
    workId = chapter.workId;
    await tx.chapter.update({
      where: { id: chapterId },
      data: { deletedAt: new Date() },
    });
    // İki adımda: tek adımda numaralar bir an çakışırdı.
    await tx.chapter.updateMany({
      where: { workId, deletedAt: null, number: { gt: number } },
      data: { number: { increment: NUMBER_OFFSET } },
    });
    await tx.chapter.updateMany({
      where: { workId, deletedAt: null, number: { gt: NUMBER_OFFSET } },
      data: { number: { decrement: NUMBER_OFFSET + 1 } },
    });
    await syncWorkStatus(tx, workId);
    log.info("chapter.deleted", { userId, chapterId });
    return success;
  });
  if (workId) await refreshListings([workId]);
  return result;
}

export function listVersions(userId: string, chapterId: string) {
  return db.chapterVersion.findMany({
    where: { chapter: own(userId, chapterId) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: VERSIONS_MAX,
    select: { id: true, createdAt: true, wordCount: true },
  });
}

export async function getVersion(
  userId: string,
  chapterId: string,
  versionId: string,
) {
  const version = await db.chapterVersion.findFirst({
    where: { id: versionId, chapter: own(userId, chapterId) },
  });
  if (!version) return null;
  return {
    ...version,
    content: cleanDocument(version.content) ?? emptyDocument(),
  };
}

/** Şimdiki metin de sürüm olarak saklanır, geri yükleme geri alınabilir. */
export async function restoreVersion(
  userId: string,
  chapterId: string,
  versionId: string,
): Promise<ActionResult> {
  const version = await getVersion(userId, chapterId, versionId);
  if (!version) return NOT_FOUND;
  return db.$transaction(async (tx) => {
    const chapter = await lockChapter(tx, userId, chapterId);
    if (!chapter) return NOT_FOUND;
    // Satırı kilitler ve açık sekmelerdeki eski metnin bunu ezmesini önler.
    const text = await tx.chapterText.update({
      where: { chapterId },
      data: { revision: { increment: 1 } },
    });
    const current = cleanDocument(text.content);
    if (current) await addVersion(tx, chapterId, current);
    await tx.chapterText.update({
      where: { chapterId },
      data: { content: version.content },
    });
    await tx.chapter.update({
      where: { id: chapterId },
      data: { wordCount: version.wordCount },
    });
    return success;
  });
}

// ---------------------------------------------------------------- onay

const pending = { status: ChapterStatus.PENDING_REVIEW, deletedAt: null };

/** Onay bekleyen bölümler, en uzun bekleyen üstte. */
export function listPendingChapters() {
  return db.chapter.findMany({
    where: pending,
    orderBy: { updatedAt: "asc" },
    take: 50,
    select: {
      id: true,
      number: true,
      title: true,
      wordCount: true,
      work: {
        select: { title: true, author: { select: { name: true } } },
      },
    },
  });
}

export async function getPendingChapter(id: string) {
  const chapter = await db.chapter.findFirst({
    where: { id, ...pending },
    select: {
      id: true,
      number: true,
      title: true,
      authorNote: true,
      text: { select: { content: true } },
      pages: {
        where: { status: PageStatus.READY },
        orderBy: { position: "asc" },
        select: { id: true, segments: true },
      },
      work: {
        select: {
          title: true,
          type: true,
          ageRating: true,
          warnings: true,
          author: { select: { id: true, name: true, username: true } },
        },
      },
    },
  });
  if (!chapter) return null;
  const { text, pages, ...rest } = chapter;
  return {
    ...rest,
    pages: readyPages(pages),
    content: cleanDocument(text?.content) ?? emptyDocument(),
  };
}

/**
 * Moderatör kararı: onayda bölüm hemen yayımlanır (takipçilere worker duyurur),
 * rette taslağa döner. Yazar iki durumda da bildirim alır.
 */
export async function reviewChapter(
  moderator: { id: string; role: Role },
  chapterId: string,
  isApproved: boolean,
  note: string,
): Promise<ActionResult> {
  const found = await db.chapter.findFirst({
    where: { id: chapterId, ...pending },
    select: {
      workId: true,
      work: { select: { author: { select: { id: true, role: true } } } },
    },
  });
  if (!found) return NOT_FOUND;
  const author = found.work.author;
  if (!canModerate(moderator, author)) return failure(403, "FORBIDDEN");

  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.chapter.updateMany({
      where: { id: chapterId, ...pending },
      data: isApproved
        ? { status: ChapterStatus.PUBLISHED, publishedAt: new Date() }
        : { status: ChapterStatus.DRAFT },
    });
    // Aynı anda başka bir moderatör karar verdiyse ikincisi bir şey yapmaz.
    if (count === 0) return false;
    if (isApproved) await syncWorkStatus(tx, found.workId);
    const action = await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        kind: isApproved
          ? ModerationKind.CHAPTER_APPROVED
          : ModerationKind.CHAPTER_DECLINED,
        targetType: "CHAPTER",
        targetId: chapterId,
        userId: author.id,
        note,
      },
      select: { id: true },
    });
    await tx.notification.create({
      data: {
        userId: author.id,
        type: NotificationType.MODERATION,
        key: `moderation:${action.id}`,
        actionId: action.id,
      },
    });
    return true;
  });
  if (!done) return NOT_FOUND;
  if (isApproved) {
    await refreshListings([found.workId]);
    await expireWorks({ id: found.workId });
  }
  return success;
}
