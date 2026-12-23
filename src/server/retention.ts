import { db } from "@/lib/db";

// Saklama ve imha politikası (/yasal/saklama). Süreler metinle aynı kalmalı.
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS);

export const RETENTION = {
  /** Kapanmış şikâyetin içerik kopyası. */
  reportSnapshotDays: 365,
  /** Sonuçlanmış telif bildiriminde bildirenin adı ve e-postası. */
  claimantDays: 2 * 365,
  /** Süresi dolmuş oturum kaydı. */
  sessionDays: 30,
  /** Okuma serisi için okunan günler. */
  readingDayDays: 400,
};

/** Her gün çalışır. Kaç satıra dokunduğunu döner. */
export async function applyRetention(now: Date) {
  const [reports, claims, sessions, verifications, readingDays] =
    await db.$transaction([
      db.report.updateMany({
        where: {
          closedAt: { lt: ago(now, RETENTION.reportSnapshotDays) },
          snapshot: { not: "" },
        },
        data: { snapshot: "", details: null },
      }),
      db.copyrightClaim.updateMany({
        where: {
          decidedAt: { lt: ago(now, RETENTION.claimantDays) },
          claimantEmail: { not: "" },
        },
        data: { claimantName: "", claimantEmail: "", claimantUserId: null },
      }),
      db.session.deleteMany({
        where: { expiresAt: { lt: ago(now, RETENTION.sessionDays) } },
      }),
      db.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
      db.readingDay.deleteMany({
        where: { day: { lt: ago(now, RETENTION.readingDayDays) } },
      }),
    ]);
  return {
    reports: reports.count,
    claims: claims.count,
    sessions: sessions.count,
    verifications: verifications.count,
    readingDays: readingDays.count,
  };
}
