import { NotificationType, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { turkeyDate } from "@/lib/format-date";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { unsubscribeToken } from "@/lib/security/unsubscribe-token";
import tr from "@/messages/tr.json";
import { chapterName, visibleNotification } from "@/server/notifications";

const t = tr.mail.digest;

const DAY = 24 * 60 * 60 * 1000;
const BATCH = 50;
const LINES = 10;

/** En son geçen akşam 18.00 (Türkiye). */
export function lastDigestHour(now: Date): Date {
  const today = new Date(`${turkeyDate(now)}T18:00:00+03:00`);
  return today <= now ? today : new Date(today.getTime() - DAY);
}

interface Recipient {
  userId: string;
  digestTriedAt: Date;
  digestedUntil: Date;
  user: { email: string; adultConfirmedAt: Date | null };
}

/** Kişi adları yazılmaz: adını reklam yapan biri posta kutusuna ulaşmasın. */
async function buildItems({ userId, digestedUntil, user }: Recipient) {
  const where = {
    ...visibleNotification({ id: userId, ...user }),
    readAt: null,
    createdAt: { gt: digestedUntil },
  };
  const [groups, chapters] = await Promise.all([
    db.notification.groupBy({ by: ["type"], where, _count: { _all: true } }),
    db.notification.findMany({
      where: { ...where, AND: { type: NotificationType.NEW_CHAPTER } },
      orderBy: { id: "desc" },
      take: LINES,
      select: {
        count: true,
        work: { select: { title: true } },
        chapter: { select: { number: true } },
      },
    }),
  ]);
  const counts = new Map(groups.map((g) => [g.type, g._count._all]));
  const line = (text: string, count = 0) =>
    count > 0 ? [text.replace("{count}", String(count))] : [];

  return [
    ...chapters.map(({ count, work, chapter }) =>
      (count > 1 ? t.chapters : t.chapter).replace(
        /\{(work|chapter|count)\}/g,
        (_, field) =>
          field === "work"
            ? (work?.title ?? "")
            : count > 1
              ? String(count)
              : chapterName(chapter?.number ?? 0),
      ),
    ),
    ...line(
      t.moreChapters,
      (counts.get(NotificationType.NEW_CHAPTER) ?? 0) - chapters.length,
    ),
    ...line(t.replies, counts.get(NotificationType.REPLY)),
    ...line(t.followers, counts.get(NotificationType.FOLLOWER)),
    ...line(t.moderation, counts.get(NotificationType.MODERATION)),
  ];
}

async function sendDigest(recipient: Recipient, now: Date): Promise<boolean> {
  const { userId, digestTriedAt, user } = recipient;
  // Önce sıra alınır: iki worker da olsa, ortada çökse de ikinci e-posta gitmez.
  const { count } = await db.notificationSettings.updateMany({
    where: { userId, digestTriedAt, emailDigest: true },
    data: { digestTriedAt: now },
  });
  if (count === 0) return false;

  const items = await buildItems(recipient);
  if (items.length === 0) return false;
  const token = encodeURIComponent(unsubscribeToken(userId));
  const url = (path: string) => new URL(path, env.AUTH_URL).href;
  const values: Record<string, string> = {
    items: items.join("\n"),
    url: url("/bildirimler"),
    off: url(`/bildirim-kapat?anahtar=${token}`),
  };
  await sendMail({
    to: user.email,
    subject: t.subject,
    text: t.text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? ""),
    // E-posta uygulamasının kendi "abonelikten çık" düğmesi (RFC 8058).
    headers: {
      "List-Unsubscribe": `<${url(`/api/unsubscribe?anahtar=${token}`)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
  // Gönderilemezse bu satıra gelinmez, aynı bildirimler yarınki özete girer.
  await db.notificationSettings.update({
    where: { userId },
    data: { digestedUntil: now },
  });
  return true;
}

/** Worker sürekli çağırır. Herkese her akşam en fazla bir özet gider. */
export async function sendDigests(now: Date): Promise<number> {
  const recipients = await db.notificationSettings.findMany({
    where: {
      emailDigest: true,
      digestTriedAt: { lt: lastDigestHour(now) },
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        emailVerified: true,
      },
    },
    orderBy: { digestTriedAt: "asc" },
    take: BATCH,
    select: {
      userId: true,
      digestTriedAt: true,
      digestedUntil: true,
      user: { select: { email: true, adultConfirmedAt: true } },
    },
  });
  let sent = 0;
  for (const recipient of recipients) {
    try {
      if (await sendDigest(recipient, now)) sent++;
    } catch (error) {
      log.error("notification.digest_failed", {
        userId: recipient.userId,
        error,
      });
    }
  }
  return sent;
}

export async function turnOffDigest(userId: string): Promise<void> {
  await db.notificationSettings.updateMany({
    where: { userId },
    data: { emailDigest: false },
  });
}
