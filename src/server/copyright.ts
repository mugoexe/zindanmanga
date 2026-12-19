import { z } from "zod";
import {
  CopyrightStatus,
  ModerationKind,
  ReportTarget,
} from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format-date";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import type { ClaimInput } from "@/lib/validators/copyright";
import { mailClaimant } from "@/server/copyright-mail";
import {
  expireTarget,
  findTarget,
  notifyDecision,
  setHidden,
} from "@/server/moderation";
import { canModerate } from "@/server/moderation-rules";
import { publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";

// Telif bildirimleri. Kaldırma bir moderasyon kararıdır (COPYRIGHT_REMOVED);
// içeriğin sahibi bu karara itiraz ederek karşı bildirimde bulunur.

const DAY = 24 * 60 * 60;
/** Bu kadar kesinleşmiş ihlalde hesap kapatma önerilir. */
export const REPEAT_LIMIT = 3;

/** Yayındaki eser veya bölüm; yaş sınıfına bakılmaz (hak sahibi üye olmayabilir). */
async function resolveUrl(url: string) {
  const path = URL.canParse(url, env.AUTH_URL)
    ? new URL(url, env.AUTH_URL).pathname
    : "";
  const work = /^\/eser\/([a-z0-9-]{1,140})\/?$/.exec(path);
  if (work?.[1]) {
    const found = await db.work.findFirst({
      where: { slug: work[1], ...publicWorkFilter },
      select: { id: true },
    });
    return found && { type: ReportTarget.WORK, id: found.id };
  }
  const chapter = /^\/oku\/([a-z0-9-]{1,140})\/([0-9a-f-]{36})\/?$/.exec(path);
  if (chapter?.[1] && z.uuid().safeParse(chapter[2]).success) {
    const found = await db.chapter.findFirst({
      where: {
        id: chapter[2],
        ...publicChapter,
        work: { slug: chapter[1], ...publicWorkFilter },
      },
      select: { id: true },
    });
    return found && { type: ReportTarget.CHAPTER, id: found.id };
  }
  return null;
}

export async function submitClaim(
  input: ClaimInput,
  user: Pick<CurrentUser, "id"> | null,
  ip: string,
): Promise<ActionResult & { claimId?: string }> {
  const perIp = { window: 60 * 60, max: 5 };
  const perEmail = { window: DAY, max: 5 };
  if (
    !(await consumeRateLimit(`copyright:${ip}`, perIp)).allowed ||
    !(
      await consumeRateLimit(
        `copyright-mail:${input.email.toLowerCase()}`,
        perEmail,
      )
    ).allowed
  ) {
    return failure(429);
  }
  const target = await resolveUrl(input.url);
  const found = target && (await findTarget(target, null));
  if (!target || !found) return failure(404, "CLAIM_NOT_FOUND");
  const claim = await db.copyrightClaim.create({
    data: {
      targetType: target.type,
      targetId: target.id,
      ownerId: found.ownerId,
      url: input.url,
      claimantName: input.name,
      claimantEmail: input.email,
      claimantUserId: user?.id,
      original: input.original,
      evidence: input.evidence,
      snapshot: found.snapshot,
    },
    select: { id: true },
  });
  return { error: null, claimId: claim.id };
}

/** Geri alınmamış telif kaldırmaları. */
export async function countStrikes(userId: string): Promise<number> {
  const removals = await db.moderationAction.findMany({
    where: { userId, kind: ModerationKind.COPYRIGHT_REMOVED },
    select: { id: true },
  });
  const reverted = await db.moderationAction.count({
    where: {
      kind: ModerationKind.APPEAL_ACCEPTED,
      appealedId: { in: removals.map(({ id }) => id) },
    },
  });
  return removals.length - reverted;
}

export async function listClaims() {
  const claims = await db.copyrightClaim.findMany({
    where: { status: CopyrightStatus.OPEN },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      targetType: true,
      claimantName: true,
      snapshot: true,
      createdAt: true,
    },
  });
  return claims.map(({ createdAt, ...rest }) => ({
    ...rest,
    date: formatDateTime(createdAt),
  }));
}

export async function getClaim(id: string) {
  const claim = await db.copyrightClaim.findUnique({ where: { id } });
  if (!claim) return null;
  const target = { type: claim.targetType, id: claim.targetId };
  const [current, owner, strikes] = await Promise.all([
    findTarget(target, null),
    db.user.findUnique({
      where: { id: claim.ownerId },
      select: { id: true, name: true, username: true, role: true },
    }),
    countStrikes(claim.ownerId),
  ]);
  return {
    ...claim,
    date: formatDateTime(claim.createdAt),
    current,
    owner,
    strikes,
  };
}

/** Kaldırırsa içerik gizlenir, yazar bildirim alır ve karşı bildirimde bulunabilir. */
export async function decideClaim(
  moderator: Pick<CurrentUser, "id" | "role">,
  claimId: string,
  isRemoved: boolean,
  note: string,
): Promise<ActionResult> {
  const claim = await db.copyrightClaim.findFirst({
    where: { id: claimId, status: CopyrightStatus.OPEN },
  });
  if (!claim) return failure(404, "NOT_FOUND");
  const owner = await db.user.findUnique({
    where: { id: claim.ownerId },
    select: { id: true, role: true },
  });
  if (!owner || !canModerate(moderator, owner)) {
    return failure(403, "FORBIDDEN");
  }
  const target = { type: claim.targetType, id: claim.targetId };
  const found = await findTarget(target, null);
  const now = new Date();
  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.copyrightClaim.updateMany({
      where: { id: claimId, status: CopyrightStatus.OPEN },
      data: {
        status: isRemoved ? CopyrightStatus.REMOVED : CopyrightStatus.REJECTED,
        decidedAt: now,
        decidedById: moderator.id,
      },
    });
    if (count === 0) return false;
    if (!isRemoved || !found) return true;
    await setHidden(tx, target, now);
    const action = await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        kind: ModerationKind.COPYRIGHT_REMOVED,
        targetType: target.type,
        targetId: target.id,
        userId: claim.ownerId,
        note,
      },
      select: { id: true },
    });
    await tx.copyrightClaim.update({
      where: { id: claimId },
      data: { actionId: action.id },
    });
    await notifyDecision(tx, action.id, claim.ownerId);
    return true;
  });
  if (!done) return failure(404, "NOT_FOUND");
  if (isRemoved && found) {
    await expireTarget(found, target.type, claim.ownerId);
  }
  await mailClaimant(claimId, isRemoved ? "removed" : "rejected", note);
  return success;
}
