import { UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { isPremium } from "@/lib/premium";
import { computeStreak, earnedBadges, istanbulDay } from "@/lib/reading-streak";
import { flushProgress } from "@/server/progress-buffer";
import { publicWorkFilter } from "@/server/public-works";

/**
 * Profildeki etkinlik özeti. Yalnızca sayılar ve rozetler döner; hangi eserin
 * ne zaman okunduğu hiçbir zaman dışarı verilmez.
 */
export async function getActivity(userId: string, now: Date) {
  await flushProgress(userId);
  const [days, worksStarted, comments, publishedWorks, user] =
    await Promise.all([
      db.readingDay.findMany({ where: { userId }, select: { day: true } }),
      db.readingProgress.count({ where: { userId } }),
      db.comment.count({ where: { userId, deletedAt: null, hiddenAt: null } }),
      db.work.count({ where: { authorId: userId, ...publicWorkFilter } }),
      db.user.findFirst({
        where: { id: userId, status: UserStatus.ACTIVE },
        select: { premiumUntil: true },
      }),
    ]);
  const dates = days.map(({ day }) => day);
  const streak = computeStreak(dates, now);
  const month = istanbulDay(now).toISOString().slice(0, 7);
  const thisMonth = dates.filter(
    (day) => day.toISOString().slice(0, 7) === month,
  ).length;
  const badges = earnedBadges({
    readingDays: dates.length,
    longestStreak: streak.longest,
    worksStarted,
    comments,
    publishedWorks,
    premium: user ? isPremium(user) : false,
  });
  return { ...streak, thisMonth, badges };
}

export async function setShowActivity(
  userId: string,
  showActivity: boolean,
): Promise<void> {
  await db.profile.upsert({
    where: { userId },
    create: { userId, showActivity },
    update: { showActivity },
  });
}
