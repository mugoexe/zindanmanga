import { Prisma } from "@/generated/prisma/client";
import { UserStatus, ReportTarget } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format-date";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import {
  repeatKey,
  type CommentInput,
  type CommentTarget,
} from "@/lib/validators/comment";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { hasLink, isMuted, isNewAccount } from "@/server/moderation-rules";
import { notifyReply } from "@/server/notifications";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";

const PAGE_SIZE = 20;
const REPLY_PAGE_SIZE = 50;
/** Listede her yorumun altında görünen son yanıtlar. */
const REPLY_PREVIEW = 3;
const REPLY_SCAN = 500;
const DAY = 24 * 60 * 60;

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt"> & {
  mutedUntil?: Date | null;
  createdAt?: Date;
};

const NOT_FOUND = failure(404, "NOT_FOUND");

/** Silinmemiş ve yazanın hesabı açık olan yorum. */
const alive = {
  deletedAt: null,
  hiddenAt: null,
  user: { status: UserStatus.ACTIVE, deletedAt: null },
};

/** Okurun şu an görebildiği, dolayısıyla yanıtlayıp beğenebildiği yorumlar. */
const reachable = (user: Reader) => ({
  ...alive,
  work: visibleWork(user),
  OR: [{ chapterId: null }, { chapter: publicChapter }],
});

// ---------------------------------------------------------------- okuma

interface Place {
  workId: string;
  chapterId: string | null;
  /** Eserin yazarı, yorumunda belli olsun diye. */
  authorId: string;
}

const commentFields = {
  id: true,
  userId: true,
  parentId: true,
  body: true,
  isSpoiler: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  hiddenAt: true,
  user: {
    select: {
      name: true,
      username: true,
      image: true,
      status: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.CommentSelect;

type Row = Prisma.CommentGetPayload<{ select: typeof commentFields }>;

/**
 * Beğeniler ayrı sorguda, yalnızca ekrandaki yorumlar için sayılır: Prisma'nın
 * `_count` alanı her seferinde bütün beğeni tablosunu tarıyor.
 */
async function describe(
  rows: Row[],
  authorId: string,
  viewerId: string | undefined,
) {
  const commentId = { in: rows.map(({ id }) => id) };
  const [counts, mine] = await Promise.all([
    db.reaction.groupBy({
      by: ["commentId"],
      where: { commentId },
      _count: { _all: true },
    }),
    viewerId
      ? db.reaction.findMany({
          where: { commentId, userId: viewerId },
          select: { commentId: true },
        })
      : [],
  ]);
  const likes = new Map(counts.map((c) => [c.commentId, c._count._all]));
  const liked = new Set(mine.map((reaction) => reaction.commentId));

  return rows.map((row) => {
    const { id, user } = row;
    // Silinen veya hesabı kapanan kişinin yorumundan hiçbir bilgi çıkmaz.
    const isGone =
      row.deletedAt !== null ||
      row.hiddenAt !== null ||
      user.status !== UserStatus.ACTIVE ||
      user.deletedAt !== null;
    if (isGone) return { id, isGone: true as const };
    return {
      id,
      isGone: false as const,
      name: user.name,
      username: user.username,
      image: user.image,
      body: row.body,
      isSpoiler: row.isSpoiler,
      isEdited: row.editedAt !== null,
      date: formatDateTime(row.createdAt),
      likes: likes.get(id) ?? 0,
      isLiked: liked.has(id),
      isMine: row.userId === viewerId,
      isWorkAuthor: row.userId === authorId,
    };
  });
}

export type CommentView = Awaited<ReturnType<typeof describe>>[number];

/** Ana yorumların yanıt sayısı ve son birkaç yanıtı. */
async function findReplies(rootIds: string[]) {
  const where = { parentId: { in: rootIds }, ...alive };
  const [counts, recent] = await Promise.all([
    db.comment.groupBy({
      by: ["parentId"],
      where,
      _count: { _all: true },
    }),
    // İç içe `take` bütün yanıtları çeker. Önce sınırlı sayıda kimlik alınır;
    // çok yanıtlı bir yorum ötekileri dışarıda bırakırsa onlarda yalnızca
    // "tamamını göster" bağlantısı görünür.
    db.comment.findMany({
      where,
      orderBy: { id: "desc" },
      take: REPLY_SCAN,
      select: { id: true, parentId: true },
    }),
  ]);
  const shown = new Map<string | null, string[]>();
  for (const { id, parentId } of recent) {
    const ids = shown.get(parentId) ?? [];
    if (ids.length < REPLY_PREVIEW) shown.set(parentId, [...ids, id]);
  }
  const rows = await db.comment.findMany({
    where: { id: { in: [...shown.values()].flat() } },
    orderBy: { id: "asc" },
    select: commentFields,
  });
  return {
    rows,
    countByRoot: new Map(counts.map((c) => [c.parentId, c._count._all])),
  };
}

/** Yeni yorum üstte. `before`: önceki sayfanın son yorumu. */
export async function listComments(
  { workId, chapterId, authorId }: Place,
  viewerId?: string,
  before?: string,
) {
  const found = await db.comment.findMany({
    where: {
      workId,
      chapterId,
      parentId: null,
      ...(before && { id: { lt: before } }),
    },
    // Kimlik zaman sıralıdır (uuid 7).
    orderBy: { id: "desc" },
    take: PAGE_SIZE + 1,
    select: commentFields,
  });
  const roots = found.slice(0, PAGE_SIZE);
  const replies = await findReplies(roots.map(({ id }) => id));
  const views = await describe([...roots, ...replies.rows], authorId, viewerId);
  const viewById = new Map(views.map((view) => [view.id, view]));

  const items = roots.flatMap(({ id }) => {
    const comment = viewById.get(id);
    const replyCount = replies.countByRoot.get(id) ?? 0;
    // Görünmeyen yorumun yeri yalnızca yanıtı varsa korunur.
    if (!comment || (comment.isGone && replyCount === 0)) return [];
    return [
      {
        comment,
        replyCount,
        replies: replies.rows.flatMap((row) =>
          row.parentId === id ? (viewById.get(row.id) ?? []) : [],
        ),
      },
    ];
  });
  return {
    items,
    next: found.length > PAGE_SIZE ? roots.at(-1)?.id : undefined,
  };
}

/** Tek yorum ve bütün yanıtları, eskiden yeniye. */
export async function getThread(
  { workId, chapterId, authorId }: Place,
  id: string,
  viewerId?: string,
  after?: string,
) {
  const where = { parentId: id, workId, chapterId, ...alive };
  const [root, replyCount, found] = await Promise.all([
    db.comment.findFirst({
      where: { id, workId, chapterId, parentId: null },
      select: commentFields,
    }),
    db.comment.count({ where }),
    db.comment.findMany({
      where: { ...where, ...(after && { id: { gt: after } }) },
      orderBy: { id: "asc" },
      take: REPLY_PAGE_SIZE + 1,
      select: commentFields,
    }),
  ]);
  if (!root) return null;
  const rows = found.slice(0, REPLY_PAGE_SIZE);
  const [comment, ...replies] = await describe(
    [root, ...rows],
    authorId,
    viewerId,
  );
  if (!comment || (comment.isGone && replyCount === 0)) return null;
  return {
    comment,
    replyCount,
    replies,
    next: found.length > REPLY_PAGE_SIZE ? rows.at(-1)?.id : undefined,
  };
}

export function countComments({
  workId,
  chapterId,
}: Omit<Place, "authorId">): Promise<number> {
  return db.comment.count({ where: { workId, chapterId, ...alive } });
}

// ---------------------------------------------------------------- yazma

async function isTooFast(user: Reader): Promise<boolean> {
  const isNew = isNewAccount(user);
  const minute = { window: 60, max: isNew ? 2 : 6 };
  const day = { window: DAY, max: isNew ? 30 : 200 };
  return (
    !(await consumeRateLimit(`comment:${user.id}`, minute)).allowed ||
    !(await consumeRateLimit(`comment-day:${user.id}`, day)).allowed
  );
}

/** Kurala uymayan ve yeni hesabın bağlantılı metni kaydedilmez. */
async function screen(
  user: Reader,
  body: string,
): Promise<ActionResult | "REVIEW" | null> {
  if (isNewAccount(user) && hasLink(body)) {
    return failure(400, "NEW_ACCOUNT_LINKS");
  }
  const found = await checkTexts([body]);
  return found === "BLOCK" ? BLOCKED : found;
}

/** Yer istemciden alınmaz: yanıtın eseri ve bölümü ana yorumdan gelir. */
async function findPlace(user: Reader, { kind, id }: CommentTarget) {
  if (kind === "work") {
    const work = await db.work.findFirst({
      where: { id, ...visibleWork(user) },
      select: { id: true },
    });
    return (
      work && {
        workId: work.id,
        chapterId: null,
        parentId: null,
        parentUserId: null,
      }
    );
  }
  if (kind === "chapter") {
    const chapter = await db.chapter.findFirst({
      where: { id, ...publicChapter, work: visibleWork(user) },
      select: { id: true, workId: true },
    });
    return (
      chapter && {
        workId: chapter.workId,
        chapterId: chapter.id,
        parentId: null,
        parentUserId: null,
      }
    );
  }
  const parent = await db.comment.findFirst({
    // Yanıta yanıt yazılmaz.
    where: { id, parentId: null, ...reachable(user) },
    select: { id: true, workId: true, chapterId: true, userId: true },
  });
  return (
    parent && {
      workId: parent.workId,
      chapterId: parent.chapterId,
      parentId: parent.id,
      parentUserId: parent.userId,
    }
  );
}

/** Aynı metni son bir günde, nereye olursa olsun, yeniden göndermek. */
async function isRepeated(userId: string, body: string): Promise<boolean> {
  const key = repeatKey(body);
  if (!key) return false;
  const recent = await db.comment.findMany({
    where: { userId, createdAt: { gt: new Date(Date.now() - DAY * 1000) } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { body: true },
  });
  return recent.some((comment) => repeatKey(comment.body) === key);
}

export async function addComment(
  user: Reader & Pick<CurrentUser, "username">,
  target: CommentTarget,
  { body, isSpoiler }: CommentInput,
): Promise<ActionResult> {
  if (!user.username) return failure(409, "USERNAME_REQUIRED");
  if (isMuted(user)) return failure(403, "MUTED");
  if (await isTooFast(user)) return failure(429);
  const screened = await screen(user, body);
  if (typeof screened === "object" && screened) return screened;
  const place = await findPlace(user, target);
  if (!place) return NOT_FOUND;
  if (await isRepeated(user.id, body)) {
    return failure(409, "COMMENT_REPEATED");
  }
  const { parentUserId, ...data } = place;
  const created = await db.$transaction(async (tx) => {
    const { id } = await tx.comment.create({
      data: { ...data, userId: user.id, body, isSpoiler },
      select: { id: true },
    });
    if (parentUserId) {
      await notifyReply(tx, {
        userId: parentUserId,
        actorId: user.id,
        commentId: id,
        workId: data.workId,
      });
    }
    return id;
  });
  if (screened === "REVIEW") {
    await flagForReview({
      type: ReportTarget.COMMENT,
      id: created,
      ownerId: user.id,
      snapshot: body,
      path: "",
    });
  }
  return success;
}

export async function editComment(
  user: Reader,
  id: string,
  { body, isSpoiler }: CommentInput,
): Promise<ActionResult> {
  if (isMuted(user)) return failure(403, "MUTED");
  if (await isTooFast(user)) return failure(429);
  const screened = await screen(user, body);
  if (typeof screened === "object" && screened) return screened;
  const { count } = await db.comment.updateMany({
    where: { id, userId: user.id, ...reachable(user) },
    data: { body, isSpoiler, editedAt: new Date() },
  });
  if (!count) return NOT_FOUND;
  if (screened === "REVIEW") {
    await flagForReview({
      type: ReportTarget.COMMENT,
      id,
      ownerId: user.id,
      snapshot: body,
      path: "",
    });
  }
  return success;
}

/** Yanıtı olmayan yorumun satırını siler. Yanıtı varsa false döner. */
async function removeRow(where: Prisma.CommentWhereInput): Promise<boolean> {
  try {
    const { count } = await db.comment.deleteMany({
      where: { ...where, replies: { none: {} } },
    });
    return count > 0;
  } catch (error) {
    // Tam o anda yanıt geldi, veritabanı silmeyi reddetti.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return false;
    }
    throw error;
  }
}

/** Eser yayından kalkmış olsa da kişi kendi yorumunu silebilir. */
export async function deleteComment(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const mine = { id, userId, deletedAt: null };
  const comment = await db.comment.findFirst({
    where: mine,
    select: { parentId: true },
  });
  if (!comment) return NOT_FOUND;

  if (!(await removeRow(mine))) {
    await db.$transaction([
      db.reaction.deleteMany({ where: { comment: mine } }),
      db.comment.updateMany({
        where: mine,
        data: { body: "", isSpoiler: false, deletedAt: new Date() },
      }),
    ]);
  }
  // Silinmiş ana yorum, son yanıtı da gidince boşuna durmasın.
  if (comment.parentId) {
    await removeRow({ id: comment.parentId, deletedAt: { not: null } });
  }
  return success;
}

export async function setCommentLike(
  user: Reader,
  id: string,
  isLiked: boolean,
): Promise<ActionResult> {
  const limit = { window: 60, max: 60 };
  if (!(await consumeRateLimit(`comment-like:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const key = { commentId: id, userId: user.id };
  if (!isLiked) {
    await db.reaction.deleteMany({ where: key });
    return success;
  }
  // Kimse kendi yorumunu beğenemez.
  const comment = await db.comment.count({
    where: { id, userId: { not: user.id }, ...reachable(user) },
  });
  if (!comment) return NOT_FOUND;
  await db.reaction.createMany({ data: [key], skipDuplicates: true });
  return success;
}
