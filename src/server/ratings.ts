import { cacheLife, cacheTag } from "next/cache";
import { UserStatus, ReportTarget } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format-date";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import { repeatKey } from "@/lib/validators/comment";
import type { RatingInput } from "@/lib/validators/rating";
import { MIN_RATINGS, refreshListings } from "@/server/listings";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { hasLink, isMuted, isNewAccount } from "@/server/moderation-rules";
import { flushProgress } from "@/server/progress-buffer";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";
import { expireRating, ratingTag } from "@/server/work-cache";

const PAGE_SIZE = 10;
const DAY = 24 * 60 * 60 * 1000;

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt"> & {
  mutedUntil?: Date | null;
  createdAt?: Date;
};

/** Kapalı hesabın puanı ortalamaya girmez, incelemesi görünmez. */
const counted = {
  hiddenAt: null,
  user: { status: UserStatus.ACTIVE, deletedAt: null },
};

/** Ortalama, yeterli puan yoksa null. */
export async function getRatingSummary(workId: string) {
  "use cache";
  // Hesap kapanınca etiket tazelenmez, birkaç dakikada kendiliğinden düzelir.
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag(ratingTag(workId));

  const { _avg, _count } = await db.rating.aggregate({
    where: { workId, ...counted },
    _avg: { score: true },
    _count: { _all: true },
  });
  const count = _count._all;
  return { count, average: count >= MIN_RATINGS ? _avg.score : null };
}

/** Başkalarının incelemeleri, yeni olan üstte. Kişininki ayrıca gösterilir. */
export async function listReviews(
  workId: string,
  viewerId?: string,
  before?: string,
) {
  const rows = await db.rating.findMany({
    where: {
      workId,
      review: { not: null },
      ...counted,
      ...(viewerId && { userId: { not: viewerId } }),
      ...(before && { id: { lt: before } }),
    },
    // Kimlik zaman sıralıdır (uuid 7).
    orderBy: { id: "desc" },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      score: true,
      review: true,
      isSpoiler: true,
      createdAt: true,
      user: { select: { name: true, username: true, image: true } },
    },
  });
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items: items.map(({ user, createdAt, review, ...rest }) => ({
      ...rest,
      ...user,
      review: review ?? "",
      date: formatDate(createdAt),
    })),
    next: rows.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

async function hasRead(userId: string, workId: string): Promise<boolean> {
  await flushProgress(userId);
  return (await db.readingProgress.count({ where: { userId, workId } })) > 0;
}

/** Kişinin puanı ve puan verip veremeyeceği. */
export async function getOwnRating(userId: string, workId: string) {
  const rating = await db.rating.findUnique({
    where: { userId_workId: { userId, workId } },
    select: { score: true, review: true, isSpoiler: true },
  });
  return {
    rating: rating && { ...rating, review: rating.review ?? "" },
    canRate: rating !== null || (await hasRead(userId, workId)),
  };
}

/** Aynı incelemeyi son bir günde başka bir esere yazmak. */
async function isRepeated(
  userId: string,
  workId: string,
  review: string,
): Promise<boolean> {
  const key = repeatKey(review);
  if (!key) return false;
  const recent = await db.rating.findMany({
    where: {
      userId,
      workId: { not: workId },
      review: { not: null },
      updatedAt: { gt: new Date(Date.now() - DAY) },
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: { review: true },
  });
  return recent.some((rating) => repeatKey(rating.review ?? "") === key);
}

export async function saveRating(
  user: Reader & Pick<CurrentUser, "username">,
  workId: string,
  { score, review, isSpoiler }: RatingInput,
): Promise<ActionResult> {
  if (!user.username) return failure(409, "USERNAME_REQUIRED");
  if (isMuted(user)) return failure(403, "MUTED");
  const limit = { window: 60, max: 10 };
  if (!(await consumeRateLimit(`rating:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const work = await db.work.count({
    // Yazar kendi eserine puan veremez.
    where: { id: workId, authorId: { not: user.id }, ...visibleWork(user) },
  });
  if (!work) return failure(404, "NOT_FOUND");
  if (!(await getOwnRating(user.id, workId)).canRate) {
    return failure(409, "NOT_READ");
  }
  if (await isRepeated(user.id, workId, review)) {
    return failure(409, "REVIEW_REPEATED");
  }
  if (isNewAccount(user) && hasLink(review)) {
    return failure(400, "NEW_ACCOUNT_LINKS");
  }
  const screened = await checkTexts([review]);
  if (screened === "BLOCK") return BLOCKED;

  const data = {
    score,
    review: review || null,
    isSpoiler: review !== "" && isSpoiler,
  };
  // Tekil anahtar, aynı anda gelen iki istekte de tek satır bırakır.
  const saved = await db.rating.upsert({
    where: { userId_workId: { userId: user.id, workId } },
    create: { userId: user.id, workId, ...data },
    update: data,
    select: { id: true },
  });
  if (screened === "REVIEW") {
    await flagForReview({
      type: ReportTarget.RATING,
      id: saved.id,
      ownerId: user.id,
      snapshot: review,
      path: "",
    });
  }
  expireRating(workId);
  await refreshListings([workId]);
  return success;
}

/** Eser yayından kalkmış olsa da kişi kendi puanını silebilir. */
export async function deleteRating(
  userId: string,
  workId: string,
): Promise<ActionResult> {
  await db.rating.deleteMany({ where: { userId, workId } });
  expireRating(workId);
  await refreshListings([workId]);
  return success;
}
