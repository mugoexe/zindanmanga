import { ReportTarget, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import {
  LIST_ITEM_LIMIT,
  LIST_LIMIT,
  type ReadingListInput,
} from "@/lib/validators/reading-list";
import { countChapters } from "@/server/chapter-counts";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";

// Okuma listeleri. Yazma işlemlerinin hepsi sahiplikle sınırlıdır: liste
// kimliği istemciden gelir ama sorgu her zaman ownerId ile daraltılır.

const PAGE_SIZE = 24;
const NOT_FOUND = failure(404, "NOT_FOUND");

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;
type Viewer = Reader | null;

/** Başkasının görebileceği liste: açık, kaldırılmamış, sahibi etkin. */
const publicList = {
  isPublic: true,
  hiddenAt: null,
  owner: {
    status: UserStatus.ACTIVE,
    deletedAt: null,
    username: { not: null },
  },
};

const rateLimited = async (userId: string) =>
  !(await consumeRateLimit(`reading-list:${userId}`, { window: 60, max: 60 }))
    .allowed;

/** Filtreden geçmeyen metin yazılmaz; şüpheli olan incelemeye düşer. */
async function screen({ title, description }: ReadingListInput) {
  return checkTexts([title, description]);
}

function flagList(
  ownerId: string,
  listId: string,
  { title, description }: ReadingListInput,
) {
  return flagForReview({
    type: ReportTarget.LIST,
    id: listId,
    ownerId,
    snapshot: `${title}\n\n${description}`,
    path: `/liste/${listId}`,
  });
}

export async function createList(
  userId: string,
  input: ReadingListInput,
): Promise<ActionResult & { id?: string }> {
  if (await rateLimited(userId)) return failure(429);
  const count = await db.readingList.count({ where: { ownerId: userId } });
  if (count >= LIST_LIMIT) return failure(409, "LIST_LIMIT");
  const screened = await screen(input);
  if (screened === "BLOCK") return BLOCKED;
  const list = await db.readingList.create({
    data: {
      ownerId: userId,
      title: input.title,
      description: input.description || null,
      isPublic: input.isPublic,
    },
    select: { id: true },
  });
  if (screened === "REVIEW") await flagList(userId, list.id, input);
  return { ...success, id: list.id };
}

export async function updateList(
  userId: string,
  listId: string,
  input: ReadingListInput,
): Promise<ActionResult> {
  if (await rateLimited(userId)) return failure(429);
  const owned = await db.readingList.count({
    where: { id: listId, ownerId: userId },
  });
  if (!owned) return NOT_FOUND;
  const screened = await screen(input);
  if (screened === "BLOCK") return BLOCKED;
  await db.readingList.updateMany({
    where: { id: listId, ownerId: userId },
    data: {
      title: input.title,
      description: input.description || null,
      isPublic: input.isPublic,
    },
  });
  if (screened === "REVIEW") await flagList(userId, listId, input);
  return success;
}

export async function deleteList(
  userId: string,
  listId: string,
): Promise<ActionResult> {
  const { count } = await db.readingList.deleteMany({
    where: { id: listId, ownerId: userId },
  });
  return count ? success : NOT_FOUND;
}

/** Okurun göremediği eser (gizli, +18, yayından kalkmış) eklenemez. */
export async function addToList(
  user: Reader,
  listId: string,
  workId: string,
): Promise<ActionResult> {
  if (await rateLimited(user.id)) return failure(429);
  const list = await db.readingList.findFirst({
    where: { id: listId, ownerId: user.id },
    select: { _count: { select: { items: true } } },
  });
  if (!list) return NOT_FOUND;
  const work = await db.work.count({
    where: { id: workId, ...visibleWork(user) },
  });
  if (!work) return NOT_FOUND;
  if (list._count.items >= LIST_ITEM_LIMIT) return failure(409, "LIST_FULL");
  await db.$transaction([
    db.readingListItem.createMany({
      data: [{ listId, workId }],
      skipDuplicates: true,
    }),
    db.readingList.updateMany({
      where: { id: listId, ownerId: user.id },
      data: { updatedAt: new Date() },
    }),
  ]);
  return success;
}

/** Eser yayından kalkmış olsa da çıkarılabilir. */
export async function removeFromList(
  userId: string,
  listId: string,
  workId: string,
): Promise<ActionResult> {
  await db.readingListItem.deleteMany({
    where: { listId, workId, list: { ownerId: userId } },
  });
  return success;
}

/** Hesap sayfası: kendi listelerin, gizliler dahil. */
export function listOwnLists(userId: string) {
  return db.readingList.findMany({
    where: { ownerId: userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      title: true,
      description: true,
      isPublic: true,
      hiddenAt: true,
      _count: { select: { items: true } },
    },
  });
}

/** Eser sayfasındaki seçici: hangi listede olduğu işaretli. */
export async function listsForWork(userId: string, workId: string) {
  const lists = await db.readingList.findMany({
    where: { ownerId: userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      title: true,
      items: { where: { workId }, select: { workId: true } },
    },
  });
  return lists.map(({ id, title, items }) => ({
    id,
    title,
    hasWork: items.length > 0,
  }));
}

/** Profilde gösterilen açık listeler. */
export function listPublicLists(ownerId: string) {
  return db.readingList.findMany({
    where: { ownerId, ...publicList },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE,
    select: {
      id: true,
      title: true,
      description: true,
      _count: { select: { items: true } },
    },
  });
}

/**
 * Liste sayfası. Sahibi gizli ya da kaldırılmış listesini de görür, başkası
 * yalnızca açık olanı. Eserler bakan kişinin görebildikleriyle sınırlıdır.
 */
export async function getList(listId: string, viewer: Viewer, cursor?: string) {
  const list = await db.readingList.findFirst({
    where: {
      id: listId,
      OR: [publicList, ...(viewer ? [{ ownerId: viewer.id }] : [])],
    },
    select: {
      id: true,
      ownerId: true,
      title: true,
      description: true,
      isPublic: true,
      hiddenAt: true,
      owner: { select: { name: true, username: true } },
    },
  });
  if (!list) return null;
  const items = await db.readingListItem.findMany({
    where: {
      listId,
      work: visibleWork(viewer ?? { adultConfirmedAt: null }),
    },
    orderBy: [{ createdAt: "desc" }, { workId: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor && {
      cursor: { listId_workId: { listId, workId: cursor } },
      skip: 1,
    }),
    select: {
      work: {
        select: {
          id: true,
          slug: true,
          title: true,
          coverKey: true,
          genre: { select: { name: true } },
        },
      },
    },
  });
  const page = items.slice(0, PAGE_SIZE).map(({ work }) => work);
  const counts = await countChapters(
    page.map(({ id }) => id),
    publicChapter,
  );
  return {
    ...list,
    items: page.map((work) => ({
      ...work,
      chapterCount: counts.get(work.id) ?? 0,
    })),
    nextCursor: items.length > PAGE_SIZE ? page.at(-1)?.id : undefined,
  };
}
