import type { Prisma } from "@/generated/prisma/client";
import {
  AgeRating,
  NotificationType,
  UserStatus,
} from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format-date";
import { log } from "@/lib/log";
import type { CurrentUser } from "@/lib/session";
import type { NotificationSettingsInput } from "@/lib/validators/notifications";
import tr from "@/messages/tr.json";
import { publicWorkFilter } from "@/server/public-works";
import { sendPush, type PushMessage } from "@/server/push";
import { visibleWork } from "@/server/reading";
import { success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";

// Site içi bildirimler. Olay başına kişiye tek satır yazılır: `key` tekildir ve
// hepsi `skipDuplicates` ile eklenir, bu yüzden her iş güvenle yinelenebilir.

const PAGE_SIZE = 20;
const BATCH = 500;
const KEEP_DAYS = 90;
/** Zildeki sayı bundan sonra "99+" olur. */
export const UNREAD_MAX = 99;

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;

const active = { status: UserStatus.ACTIVE, deletedAt: null };

/** Ayar satırı yoksa bildirim açıktır. */
const wants = (
  setting: "newChapter" | "reply" | "follower",
): Prisma.UserWhereInput => ({
  ...active,
  OR: [
    { notificationSettings: null },
    { notificationSettings: { [setting]: true } },
  ],
});

// ---------------------------------------------------------------- yazma

async function notifyOne(
  tx: Prisma.TransactionClient,
  setting: "reply" | "follower",
  data: Prisma.NotificationCreateManyInput,
): Promise<void> {
  if (data.userId === data.actorId) return;
  const count = await tx.user.count({
    where: { id: data.userId, ...wants(setting) },
  });
  if (count === 0) return;
  await tx.notification.createMany({ data: [data], skipDuplicates: true });
}

export function notifyReply(
  tx: Prisma.TransactionClient,
  data: { userId: string; actorId: string; commentId: string; workId: string },
): Promise<void> {
  return notifyOne(tx, "reply", {
    ...data,
    type: NotificationType.REPLY,
    key: `reply:${data.commentId}`,
  });
}

/** Bırakıp yeniden takip eden kişi ikinci kez bildirim göndermez. */
export function notifyFollower(
  tx: Prisma.TransactionClient,
  data: { userId: string; actorId: string },
): Promise<void> {
  return notifyOne(tx, "follower", {
    ...data,
    type: NotificationType.FOLLOWER,
    key: `follower:${data.actorId}`,
  });
}

interface NewChapters {
  id: string;
  title: string;
  slug: string;
  authorId: string;
  ageRating: AgeRating;
  chapters: { id: string; number: number; updatedAt: Date }[];
}

/**
 * Tarayıcı bildirimi kilit ekranında da görünür: +18 eserin adı yazılmaz,
 * bildirim listesine götürür.
 */
function pushMessage(work: NewChapters): PushMessage {
  const first = work.chapters[0]!;
  const tag = `chapter:${work.id}`;
  if (work.ageRating === AgeRating.AGE_18)
    return {
      title: t.pushAdultTitle,
      body: t.pushAdultBody,
      url: "/bildirimler",
      tag,
    };
  return {
    title: work.title,
    body:
      work.chapters.length > 1
        ? t.pushChapters.replace("{count}", String(work.chapters.length))
        : t.pushChapter.replace("{chapter}", chapterName(first.number)),
    url: `/oku/${work.slug}/${first.id}`,
    tag,
  };
}

async function announce(work: NewChapters): Promise<void> {
  const [first] = work.chapters;
  if (!first) return;
  const message = pushMessage(work);
  let cursor: string | undefined;
  do {
    const follows = await db.follow.findMany({
      where: {
        OR: [{ workId: work.id }, { authorId: work.authorId }],
        userId: { not: work.authorId },
        user: {
          ...wants("newChapter"),
          ...(work.ageRating === AgeRating.AGE_18 && {
            adultConfirmedAt: { not: null },
          }),
        },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true, userId: true },
    });
    await db.notification.createMany({
      // Hem yazarı hem eseri takip edene de tek satır düşer.
      data: follows.map(({ userId }) => ({
        userId,
        type: NotificationType.NEW_CHAPTER,
        key: `chapter:${first.id}`,
        workId: work.id,
        chapterId: first.id,
        count: work.chapters.length,
      })),
      skipDuplicates: true,
    });
    try {
      await sendPush(
        follows.map(({ userId }) => userId),
        message,
      );
    } catch (error) {
      // Tarayıcı bildirimi gitmese de site içi bildirim yazıldı, duyuru sürer.
      log.error("push.announce_failed", { workId: work.id, error });
    }
    cursor = follows.length === BATCH ? follows.at(-1)?.id : undefined;
  } while (cursor);

  await db.$transaction(
    work.chapters.map(({ id, updatedAt }) =>
      db.chapter.update({
        where: { id },
        // Duyuru, yazarın gördüğü düzenlenme zamanını değiştirmesin.
        data: { announcedAt: new Date(), updatedAt },
      }),
    ),
  );
}

/**
 * Worker çağırır: yayımlanmış ama duyurulmamış bölümleri takipçilere bildirir.
 * Bir eserde birden çok bölüm biriktiyse takipçiye tek bildirim gider.
 */
export async function announceChapters(): Promise<number> {
  const works = await db.work.findMany({
    where: {
      ...publicWorkFilter,
      chapters: { some: { ...publicChapter, announcedAt: null } },
    },
    take: 50,
    select: {
      id: true,
      title: true,
      slug: true,
      authorId: true,
      ageRating: true,
      chapters: {
        where: { ...publicChapter, announcedAt: null },
        orderBy: { number: "asc" },
        select: { id: true, number: true, updatedAt: true },
      },
    },
  });
  let count = 0;
  for (const work of works) {
    try {
      await announce(work);
      count += work.chapters.length;
    } catch (error) {
      // Öteki eserler beklemesin. Bu eser sonraki turda baştan denenir.
      log.error("notification.announce_failed", { workId: work.id, error });
    }
  }
  return count;
}

export async function deleteOldNotifications(now: Date): Promise<number> {
  const before = new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await db.notification.deleteMany({
    where: { createdAt: { lt: before } },
  });
  return count;
}

// ---------------------------------------------------------------- okuma

/** Yayından kalkan, silinen veya hesabı kapanan şeyin bildirimi görünmez. */
export const visibleNotification = (
  user: Reader,
): Prisma.NotificationWhereInput => ({
  userId: user.id,
  OR: [
    {
      type: NotificationType.NEW_CHAPTER,
      work: visibleWork(user),
      chapter: publicChapter,
    },
    {
      type: NotificationType.REPLY,
      work: visibleWork(user),
      actor: active,
      comment: {
        deletedAt: null,
        hiddenAt: null,
        OR: [{ chapterId: null }, { chapter: publicChapter }],
      },
    },
    { type: NotificationType.FOLLOWER, actor: active },
    { type: NotificationType.MODERATION },
    { type: NotificationType.TIP, actor: active, tip: { isNot: null } },
    { type: NotificationType.PREMIUM_ENDING },
  ],
});

export function countUnread(user: Reader): Promise<number> {
  return db.notification.count({
    where: { ...visibleNotification(user), readAt: null },
    take: UNREAD_MAX + 1,
  });
}

export const chapterName = (number: number) =>
  tr.work.chapterNumber.replace("{number}", String(number));

const t = tr.notifications;

export async function listNotifications(user: Reader, before?: string) {
  const rows = await db.notification.findMany({
    where: {
      ...visibleNotification(user),
      ...(before && { id: { lt: before } }),
    },
    // Kimlik zaman sıralıdır (uuid 7).
    orderBy: { id: "desc" },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      type: true,
      key: true,
      count: true,
      readAt: true,
      createdAt: true,
      actor: { select: { name: true, username: true } },
      work: { select: { title: true, slug: true } },
      chapter: { select: { id: true, number: true } },
      comment: { select: { parentId: true, chapterId: true } },
      action: { select: { kind: true, until: true } },
      tip: { select: { amount: true } },
    },
  });
  const items = rows.slice(0, PAGE_SIZE).map((row) => {
    const { actor, work, chapter, comment, action, tip } = row;
    const base = {
      id: row.id,
      isUnread: row.readAt === null,
      date: formatDateTime(row.createdAt),
    };
    const name = actor?.name ?? "";
    const title = work?.title ?? "";
    if (action) {
      const texts: Partial<Record<string, string>> = t.moderation;
      return {
        ...base,
        href: "/hesap/kararlar",
        text: (texts[action.kind] ?? "").replace("{date}", () =>
          action.until ? formatDateTime(action.until) : "",
        ),
      };
    }
    if (row.type === NotificationType.PREMIUM_ENDING) {
      // Anahtar bitiş anını taşır: premium:<ISO tarih>.
      const ends = new Date(row.key.slice("premium:".length));
      return {
        ...base,
        href: "/hesap/premium",
        text: t.premiumEnding.replace("{date}", () =>
          Number.isNaN(ends.getTime()) ? "" : formatDateTime(ends),
        ),
      };
    }
    if (tip) {
      return {
        ...base,
        href: "/studyo/kazanc",
        text: t.tip.replace(/\{(name|work|amount)\}/g, (_, field) =>
          field === "name"
            ? name
            : field === "work"
              ? title
              : String(tip.amount),
        ),
      };
    }
    if (comment && work) {
      const page = comment.chapterId
        ? `/oku/${work.slug}/${comment.chapterId}`
        : `/eser/${work.slug}`;
      return {
        ...base,
        href: `${page}?yorum=${comment.parentId}#yorumlar`,
        text: t.reply.replace(/\{(name|work)\}/g, (_, field) =>
          field === "name" ? name : title,
        ),
      };
    }
    if (chapter && work) {
      const text = row.count > 1 ? t.chapters : t.chapter;
      const what =
        row.count > 1 ? String(row.count) : chapterName(chapter.number);
      return {
        ...base,
        href: `/oku/${work.slug}/${chapter.id}`,
        text: text.replace(/\{(work|chapter|count)\}/g, (_, field) =>
          field === "work" ? title : what,
        ),
      };
    }
    return {
      ...base,
      href: actor?.username ? `/yazar/${actor.username}` : "/bildirimler",
      text: t.follower.replace("{name}", () => name),
    };
  });
  return {
    items,
    next: rows.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

/** `id` verilmezse hepsini okundu yapar. */
export async function markRead(
  userId: string,
  id?: string,
): Promise<ActionResult> {
  await db.notification.updateMany({
    where: { userId, readAt: null, ...(id && { id }) },
    data: { readAt: new Date() },
  });
  return success;
}

// ---------------------------------------------------------------- ayarlar

export async function getNotificationSettings(
  userId: string,
): Promise<NotificationSettingsInput> {
  const saved = await db.notificationSettings.findUnique({
    where: { userId },
    select: {
      newChapter: true,
      reply: true,
      follower: true,
      emailDigest: true,
    },
  });
  return (
    saved ?? {
      newChapter: true,
      reply: true,
      follower: true,
      emailDigest: false,
    }
  );
}

export async function saveNotificationSettings(
  userId: string,
  settings: NotificationSettingsInput,
): Promise<ActionResult> {
  const now = new Date();
  await db.$transaction(async (tx) => {
    // Özet yeni açıldıysa eski bildirimler değil, bundan sonrakiler gider.
    if (settings.emailDigest) {
      await tx.notificationSettings.updateMany({
        where: { userId, emailDigest: false },
        data: { digestTriedAt: now, digestedUntil: now },
      });
    }
    await tx.notificationSettings.upsert({
      where: { userId },
      create: { userId, ...settings },
      update: settings,
    });
  });
  return success;
}
