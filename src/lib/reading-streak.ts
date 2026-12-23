// Okuma serisi ve rozetler. Saf hesap: veritabanına dokunmaz, test edilebilir.

const DAY = 24 * 60 * 60 * 1000;

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Anın Türkiye saatindeki takvim günü, UTC gece yarısı olarak (DATE sütunu). */
export function istanbulDay(at: Date): Date {
  return new Date(`${dayFormat.format(at)}T00:00:00Z`);
}

export interface Streak {
  /** Bugün ya da dün biten, art arda okunan gün sayısı. */
  current: number;
  longest: number;
}

/** Günler tekrarsız ve herhangi bir sırada gelebilir. */
export function computeStreak(days: Date[], now: Date): Streak {
  const sorted = [...new Set(days.map((day) => day.getTime()))].sort(
    (a, b) => a - b,
  );
  let longest = 0;
  let run = 0;
  let previous: number | undefined;
  for (const day of sorted) {
    run = previous !== undefined && day - previous === DAY ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  const today = istanbulDay(now).getTime();
  // Bugün henüz okunmadıysa seri dünkü okumayla sürüyor sayılır.
  const alive =
    previous !== undefined && (previous === today || previous === today - DAY);
  return { current: alive ? run : 0, longest };
}

export interface ActivityStats {
  readingDays: number;
  longestStreak: number;
  worksStarted: number;
  comments: number;
  publishedWorks: number;
  premium: boolean;
}

export const BADGES = [
  "firstRead",
  "tenWorks",
  "streak7",
  "streak30",
  "commenter",
  "author",
  "premium",
] as const;

export type Badge = (typeof BADGES)[number];

const RULES: Record<Badge, (stats: ActivityStats) => boolean> = {
  firstRead: (s) => s.worksStarted >= 1,
  tenWorks: (s) => s.worksStarted >= 10,
  streak7: (s) => s.longestStreak >= 7,
  streak30: (s) => s.longestStreak >= 30,
  commenter: (s) => s.comments >= 1,
  author: (s) => s.publishedWorks >= 1,
  premium: (s) => s.premium,
};

/** Kazanılan rozetler, BADGES sırasıyla. */
export function earnedBadges(stats: ActivityStats): Badge[] {
  return BADGES.filter((badge) => RULES[badge](stats));
}
