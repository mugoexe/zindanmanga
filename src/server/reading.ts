import { AgeRating, ChapterStatus } from "@/generated/prisma/enums";
import { ADULT_AGE, ageOn } from "@/lib/age";
import { db } from "@/lib/db";
import { FINISHED } from "@/lib/reading-position";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import type { MergeInput, ProgressInput } from "@/lib/validators/reading";
import { bufferPlaces, flushProgress } from "@/server/progress-buffer";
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

/** Yaşını onaylamamış okura 18 yaş ve üstü eser hiçbir listede çıkmaz. */
export const visibleAge = (user: Pick<CurrentUser, "adultConfirmedAt">) =>
  user.adultConfirmedAt ? {} : { ageRating: { not: AgeRating.AGE_18 } };

/** Bu okurun açabileceği eserler. */
export const visibleWork = (user: Pick<CurrentUser, "adultConfirmedAt">) => ({
  ...publicWorkFilter,
  ...visibleAge(user),
});

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;

const readableChapters = (user: Reader, ids: string[]) =>
  db.chapter.findMany({
    where: {
      id: { in: ids },
      status: ChapterStatus.PUBLISHED,
      deletedAt: null,
      work: visibleWork(user),
    },
    select: { id: true, workId: true },
  });

/** Kaldığı yeri yazar. Okurun göremeyeceği bölüm için kayıt açılmaz. */
export async function saveProgress(
  user: Reader,
  { chapterId, position }: ProgressInput,
): Promise<ActionResult> {
  const limit = { window: 60, max: 120 };
  if (!(await consumeRateLimit(`progress:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const [chapter] = await readableChapters(user, [chapterId]);
  if (!chapter) return failure(404, "NOT_FOUND");

  await bufferPlaces(user.id, [
    { workId: chapter.workId, chapterId, position, at: Date.now() },
  ]);
  return success;
}

/**
 * Misafirken tarayıcıda biriken yerleri hesaba taşır. Aynı eserde hangisi daha
 * yeniyse o kalır. Okunamayan bölümler sessizce atlanır.
 */
export async function mergeProgress(
  user: Reader,
  { places }: MergeInput,
): Promise<ActionResult> {
  const limit = { window: 60 * 60, max: 20 };
  if (!(await consumeRateLimit(`progress-merge:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  await flushProgress(user.id);
  const chapters = await readableChapters(
    user,
    places.map(({ chapterId }) => chapterId),
  );
  const workByChapter = new Map(chapters.map((c) => [c.id, c.workId]));
  const saved = await db.readingProgress.findMany({
    where: {
      userId: user.id,
      workId: { in: chapters.map(({ workId }) => workId) },
    },
    select: { workId: true, updatedAt: true },
  });
  const savedAt = new Map(saved.map((s) => [s.workId, s.updatedAt.getTime()]));

  const now = Date.now();
  const newer = places.flatMap(({ chapterId, position, savedAt: guestAt }) => {
    const workId = workByChapter.get(chapterId);
    // Cihazın saati ileri olabilir.
    const at = Math.min(guestAt, now);
    return workId && at > (savedAt.get(workId) ?? 0)
      ? [{ workId, chapterId, position, at }]
      : [];
  });
  // Aynı eserden iki kayıt gelirse en yenisi sona, yani üste yazılır.
  await bufferPlaces(
    user.id,
    newer.sort((a, b) => a.at - b.at),
  );
  return success;
}

export async function getPosition(
  userId: string,
  chapterId: string,
): Promise<number> {
  await flushProgress(userId);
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
  await flushProgress(userId);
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
