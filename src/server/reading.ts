import { AgeRating, ChapterStatus } from "@/generated/prisma/enums";
import { ADULT_AGE, ageOn } from "@/lib/age";
import { db } from "@/lib/db";
import { FINISHED } from "@/lib/reading-position";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import type { ProgressInput } from "@/lib/validators/reading";
import { getPublicWork, publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";

/** 18 yaş ve üstü eserde okurdan ne isteneceği. */
export type AgeGateStep = "signIn" | "ask" | "rejected";

/**
 * Yaş kapısı. Eser ve okuma sayfaları veriyi buradan alır: 18 yaş ve üstü eser
 * yalnızca yaşını onaylamış hesaba, sunucuda karar verilerek açılır.
 */
export async function openWork(slug: string) {
  const work = await getPublicWork(slug);
  if (!work) return null;
  if (!work.isAdult) return { work, gate: null, canSeeAdult: false };

  const user = await getCurrentUser();
  if (user?.adultConfirmedAt) {
    const adultWork = await getPublicWork(slug, true);
    return adultWork && !adultWork.isAdult
      ? { work: adultWork, gate: null, canSeeAdult: true }
      : null;
  }
  const gate: AgeGateStep = !user
    ? "signIn"
    : user.adultRejectedAt
      ? "rejected"
      : "ask";
  return { work: null, gate, canSeeAdult: false };
}

/**
 * Doğum tarihi saklanmaz, yalnızca sonucu yazılır. Cevap tek seferliktir:
 * küçük olduğunu söyleyen, tarihi değiştirip yeniden deneyemez.
 */
export async function answerAge(
  userId: string,
  birthDate: string,
): Promise<ActionResult> {
  const now = new Date();
  await db.user.updateMany({
    where: { id: userId, adultConfirmedAt: null, adultRejectedAt: null },
    data:
      ageOn(birthDate, now) >= ADULT_AGE
        ? { adultConfirmedAt: now }
        : { adultRejectedAt: now },
  });
  return success;
}

/** Kaldığı yeri yazar. Okurun göremeyeceği bölüm için kayıt açılmaz. */
export async function saveProgress(
  user: Pick<CurrentUser, "id" | "adultConfirmedAt">,
  { chapterId, position }: ProgressInput,
): Promise<ActionResult> {
  const limit = { window: 60, max: 120 };
  if (!(await consumeRateLimit(`progress:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const chapter = await db.chapter.findFirst({
    where: {
      id: chapterId,
      status: ChapterStatus.PUBLISHED,
      deletedAt: null,
      work: {
        ...publicWorkFilter,
        ...(!user.adultConfirmedAt && { ageRating: { not: AgeRating.AGE_18 } }),
      },
    },
    select: { workId: true },
  });
  if (!chapter) return failure(404, "NOT_FOUND");

  const key = { userId: user.id, workId: chapter.workId };
  const place = { chapterId, position };
  await db.readingProgress.upsert({
    where: { userId_workId: key },
    update: place,
    create: { ...key, ...place },
  });
  return success;
}

export async function getPosition(
  userId: string,
  chapterId: string,
): Promise<number> {
  const progress = await db.readingProgress.findFirst({
    where: { userId, chapterId },
    select: { position: true },
  });
  return progress?.position ?? 0;
}

/**
 * "Devam et" düğmesinin götüreceği bölüm. Biten bölümde sonraki yayındaki
 * bölüme geçer. Bölüm artık yayında değilse null döner.
 */
export async function getContinueChapter(userId: string, slug: string) {
  const progress = await db.readingProgress.findFirst({
    where: {
      userId,
      work: { slug },
      chapter: { status: ChapterStatus.PUBLISHED, deletedAt: null },
    },
    select: {
      position: true,
      workId: true,
      chapter: { select: { id: true, number: true } },
    },
  });
  if (!progress) return null;
  const { chapter, position, workId } = progress;
  if (position < FINISHED) return chapter;

  const next = await db.chapter.findFirst({
    where: {
      workId,
      status: ChapterStatus.PUBLISHED,
      deletedAt: null,
      number: { gt: chapter.number },
    },
    orderBy: { number: "asc" },
    select: { id: true, number: true },
  });
  return next ?? chapter;
}
