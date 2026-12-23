import type { Prisma } from "@/generated/prisma/client";
import {
  AppealStatus,
  ModerationKind,
  NotificationType,
  ReportReason,
  ReportStatus,
  ReportTarget,
  Role,
  UserStatus,
} from "@/generated/prisma/enums";
import { cleanDocument, documentText } from "@/lib/chapter-document";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";
import { log } from "@/lib/log";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import type {
  AppealDecisionInput,
  DecisionInput,
  ReportInput,
  Target,
} from "@/lib/validators/moderation";
import { refreshAuthorListings, refreshListings } from "@/server/listings";
import { mailClaimant } from "@/server/copyright-mail";
import { purgeWorkPages } from "@/server/cdn";
import { canModerate } from "@/server/moderation-rules";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";
import { publicChapter } from "@/server/visibility";
import {
  expireAuthor,
  expireRating,
  expireShelves,
  expireWorks,
} from "@/server/work-cache";

// Şikâyetler, kararlar ve itirazlar. Kararlar ModerationAction'a yazılır ve
// veritabanı onları değiştirtmez. Yetki (moderatör rolü) çağıranda denetlenir;
// burada kimin kime karar verebileceği (canModerate) denetlenir.

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;
type Staff = Pick<CurrentUser, "id" | "role">;

const QUEUE_SIZE = 50;
const SNAPSHOT_MAX = 4000;
const DAY = 24 * 60 * 60 * 1000;

/** Büyük olan önce. Çocuk istismarı her şeyin önünde. */
const PRIORITY: Record<ReportReason, number> = {
  SEXUAL_MINOR: 100,
  HATE: 50,
  HARASSMENT: 40,
  VIOLENCE: 40,
  SEXUAL: 30,
  IMPERSONATION: 20,
  COPYRIGHT: 20,
  SPAM: 10,
  OTHER: 10,
  FILTER: 15,
};

const active = { status: UserStatus.ACTIVE, deletedAt: null };
const NOT_FOUND = failure(404, "NOT_FOUND");
const FORBIDDEN = failure(403, "FORBIDDEN");

export interface Found {
  ownerId: string;
  workId: string | null;
  snapshot: string;
  path: string;
  hiddenAt: Date | null;
}

const clip = (text: string) => text.trim().slice(0, SNAPSHOT_MAX);

/**
 * Şikâyet edilen şey. `viewer` verilirse yalnızca onun görebildiği bulunur;
 * moderatör için (viewer null) kaldırılmışlar da bulunur.
 */
export async function findTarget(
  { type, id }: Target,
  viewer: Reader | null,
): Promise<Found | null> {
  const seen = <T extends object>(filter: T) => (viewer ? filter : {});
  switch (type) {
    case ReportTarget.WORK: {
      const work = await db.work.findFirst({
        where: {
          id,
          deletedAt: null,
          ...seen(visibleWork(viewer ?? { adultConfirmedAt: null })),
        },
        select: {
          authorId: true,
          title: true,
          synopsis: true,
          slug: true,
          hiddenAt: true,
        },
      });
      return (
        work && {
          ownerId: work.authorId,
          workId: id,
          snapshot: clip(`${work.title}\n\n${work.synopsis}`),
          path: `/eser/${work.slug}`,
          hiddenAt: work.hiddenAt,
        }
      );
    }
    case ReportTarget.CHAPTER: {
      const chapter = await db.chapter.findFirst({
        where: {
          id,
          deletedAt: null,
          ...seen({
            ...publicChapter,
            work: visibleWork(viewer ?? { adultConfirmedAt: null }),
          }),
        },
        select: {
          number: true,
          title: true,
          hiddenAt: true,
          text: { select: { content: true } },
          work: {
            select: { id: true, authorId: true, slug: true, title: true },
          },
        },
      });
      if (!chapter) return null;
      const document = cleanDocument(chapter.text?.content);
      return {
        ownerId: chapter.work.authorId,
        workId: chapter.work.id,
        snapshot: clip(
          `${chapter.work.title}, ${chapter.number}. ${chapter.title}\n\n${
            document ? documentText(document) : ""
          }`,
        ),
        path: `/oku/${chapter.work.slug}/${id}`,
        hiddenAt: chapter.hiddenAt,
      };
    }
    case ReportTarget.COMMENT: {
      const comment = await db.comment.findFirst({
        where: {
          id,
          deletedAt: null,
          ...seen({
            hiddenAt: null,
            work: visibleWork(viewer ?? { adultConfirmedAt: null }),
            OR: [{ chapterId: null }, { chapter: publicChapter }],
          }),
        },
        select: {
          userId: true,
          body: true,
          parentId: true,
          chapterId: true,
          hiddenAt: true,
          work: { select: { slug: true } },
        },
      });
      if (!comment) return null;
      const page = comment.chapterId
        ? `/oku/${comment.work.slug}/${comment.chapterId}`
        : `/eser/${comment.work.slug}`;
      return {
        ownerId: comment.userId,
        workId: null,
        snapshot: clip(comment.body),
        path: `${page}?yorum=${comment.parentId ?? id}#yorumlar`,
        hiddenAt: comment.hiddenAt,
      };
    }
    case ReportTarget.RATING: {
      const rating = await db.rating.findFirst({
        where: {
          id,
          review: { not: null },
          ...seen({
            hiddenAt: null,
            work: visibleWork(viewer ?? { adultConfirmedAt: null }),
          }),
        },
        select: {
          userId: true,
          score: true,
          review: true,
          hiddenAt: true,
          work: { select: { id: true, slug: true } },
        },
      });
      return (
        rating && {
          ownerId: rating.userId,
          workId: rating.work.id,
          snapshot: clip(`${rating.score}/5\n\n${rating.review ?? ""}`),
          path: `/eser/${rating.work.slug}#puanlar`,
          hiddenAt: rating.hiddenAt,
        }
      );
    }
    case ReportTarget.USER: {
      const user = await db.user.findFirst({
        where: { id, ...seen({ ...active, username: { not: null } }) },
        select: {
          name: true,
          username: true,
          profile: { select: { bio: true } },
        },
      });
      return (
        user && {
          ownerId: id,
          workId: null,
          snapshot: clip(
            `${user.name} (@${user.username ?? ""})\n\n${user.profile?.bio ?? ""}`,
          ),
          path: `/yazar/${user.username ?? ""}`,
          hiddenAt: null,
        }
      );
    }
    case ReportTarget.LIST: {
      const list = await db.readingList.findFirst({
        where: {
          id,
          ...seen({
            isPublic: true,
            hiddenAt: null,
            owner: { ...active, username: { not: null } },
          }),
        },
        select: {
          ownerId: true,
          title: true,
          description: true,
          hiddenAt: true,
        },
      });
      return (
        list && {
          ownerId: list.ownerId,
          workId: null,
          snapshot: clip(`${list.title}\n\n${list.description ?? ""}`),
          path: `/liste/${id}`,
          hiddenAt: list.hiddenAt,
        }
      );
    }
  }
}

// ---------------------------------------------------------------- şikâyet

/** Aynı şeyi ikinci kez şikâyet etmek hata değildir, yok sayılır. */
export async function report(
  user: Reader,
  target: Target,
  { reason, details }: ReportInput,
): Promise<ActionResult> {
  const limit = { window: 60 * 60, max: 20 };
  if (!(await consumeRateLimit(`report:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  const found = await findTarget(target, user);
  if (!found || found.ownerId === user.id) return NOT_FOUND;
  await db.report.createMany({
    data: [
      {
        reporterId: user.id,
        targetType: target.type,
        targetId: target.id,
        ownerId: found.ownerId,
        reason,
        details: details || null,
        snapshot: found.snapshot,
        path: found.path,
        priority: PRIORITY[reason],
      },
    ],
    skipDuplicates: true,
  });
  if (reason === ReportReason.SEXUAL_MINOR) {
    log.warn("report.urgent", { targetType: target.type, targetId: target.id });
    await autoHide(user.id, target, found);
  }
  return success;
}

/**
 * Çocuk istismarı şikâyetinde içerik, moderatör bakana dek hemen gizlenir.
 * Kötüye kullanılmasın diye yalnızca en az bir günlük, e-postası doğrulanmış
 * hesaplar ve hesap başına günde 3 kez. Kişiye bildirim gitmez.
 */
async function autoHide(
  reporterId: string,
  target: Target,
  found: Found,
): Promise<void> {
  if (target.type === ReportTarget.USER || found.hiddenAt) return;
  const reporter = await db.user.findUnique({
    where: { id: reporterId },
    select: { createdAt: true, emailVerified: true },
  });
  if (!reporter?.emailVerified) return;
  if (Date.now() - reporter.createdAt.getTime() < DAY) return;
  const limit = { window: DAY / 1000, max: 3 };
  if (!(await consumeRateLimit(`auto-hide:${reporterId}`, limit)).allowed) {
    return;
  }
  await db.$transaction(async (tx) => {
    await setHidden(tx, target, new Date());
    await tx.moderationAction.create({
      data: {
        moderatorId: null,
        kind: ModerationKind.AUTO_HIDDEN,
        targetType: target.type,
        targetId: target.id,
        userId: found.ownerId,
        note: tr.moderation.autoHidden,
      },
    });
  });
  log.warn("report.auto_hidden", {
    targetType: target.type,
    targetId: target.id,
  });
  await expireTarget(found, target.type, found.ownerId);
}

/** Açık şikâyetler hedef başına tek satır, en acil ve en eski üstte. */
export async function listQueue() {
  const groups = await db.report.groupBy({
    by: ["targetType", "targetId"],
    where: { status: ReportStatus.OPEN },
    _count: { _all: true },
    _max: { priority: true },
    _min: { createdAt: true },
    orderBy: [{ _max: { priority: "desc" } }, { _min: { createdAt: "asc" } }],
    take: QUEUE_SIZE,
  });
  const targets = groups.map(({ targetType, targetId }) => ({
    targetType,
    targetId,
  }));
  // Hedef başına nedenler ve ilk şikâyetteki metin: sayıları sınırlıdır.
  const [reasons, firsts] = await Promise.all([
    db.report.findMany({
      where: { status: ReportStatus.OPEN, OR: targets },
      distinct: ["targetType", "targetId", "reason"],
      select: { targetType: true, targetId: true, reason: true },
    }),
    db.report.findMany({
      where: { status: ReportStatus.OPEN, OR: targets },
      distinct: ["targetType", "targetId"],
      orderBy: [
        { targetType: "asc" },
        { targetId: "asc" },
        { createdAt: "asc" },
      ],
      select: { targetType: true, targetId: true, snapshot: true },
    }),
  ]);
  const key = (row: { targetType: string; targetId: string }) =>
    `${row.targetType}:${row.targetId}`;
  const snapshots = new Map(firsts.map((row) => [key(row), row.snapshot]));
  return groups.map((group) => ({
    type: group.targetType,
    id: group.targetId,
    count: group._count._all,
    since: formatDateTime(group._min.createdAt ?? new Date()),
    reasons: reasons
      .filter((row) => key(row) === key(group))
      .map(({ reason }) => reason),
    snapshot: snapshots.get(key(group)) ?? "",
  }));
}

/** Uyarı, sonra susturma, sonra hesap kapatma. */
function nextStep(history: { kind: ModerationKind }[]) {
  const counts = (kind: ModerationKind) =>
    history.filter((action) => action.kind === kind).length;
  if (counts(ModerationKind.MUTE) > 0) return ModerationKind.BAN;
  // Kesinleşmiş 3 telif ihlali hesap kapatmayı gerektirir.
  if (counts(ModerationKind.COPYRIGHT_REMOVED) >= 3) return ModerationKind.BAN;
  const removals =
    counts(ModerationKind.REMOVE) + counts(ModerationKind.COPYRIGHT_REMOVED);
  if (counts(ModerationKind.WARN) + removals > 0) {
    return ModerationKind.MUTE;
  }
  return ModerationKind.WARN;
}

export async function getCase(target: Target) {
  const [found, reports] = await Promise.all([
    findTarget(target, null),
    db.report.findMany({
      where: { targetType: target.type, targetId: target.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        reason: true,
        details: true,
        status: true,
        snapshot: true,
        path: true,
        ownerId: true,
        createdAt: true,
        reporter: { select: { name: true, username: true } },
      },
    }),
  ]);
  const ownerId = found?.ownerId ?? reports[0]?.ownerId;
  if (!ownerId) return null;
  const [owner, history] = await Promise.all([
    db.user.findUnique({
      where: { id: ownerId },
      select: {
        id: true,
        name: true,
        username: true,
        role: true,
        status: true,
        mutedUntil: true,
      },
    }),
    db.moderationAction.findMany({
      where: {
        userId: ownerId,
        kind: { notIn: [ModerationKind.REJECT] },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, kind: true, note: true, createdAt: true },
    }),
  ]);
  if (!owner) return null;
  // Geri alınan kararlar kademeye sayılmaz.
  const reverted = new Set(
    (
      await db.moderationAction.findMany({
        where: {
          kind: ModerationKind.APPEAL_ACCEPTED,
          appealedId: { in: history.map(({ id }) => id) },
        },
        select: { appealedId: true },
      })
    ).map(({ appealedId }) => appealedId),
  );
  return {
    current: found,
    reports: reports.map(({ createdAt, ...rest }) => ({
      ...rest,
      date: formatDateTime(createdAt),
    })),
    owner,
    history: history.map(({ createdAt, ...rest }) => ({
      ...rest,
      date: formatDateTime(createdAt),
      isReverted: reverted.has(rest.id),
    })),
    suggested: nextStep(history.filter(({ id }) => !reverted.has(id))),
  };
}

// ---------------------------------------------------------------- karar

export type Tx = Prisma.TransactionClient;

export async function setHidden(
  tx: Tx,
  { type, id }: Target,
  hiddenAt: Date | null,
): Promise<void> {
  const data = { hiddenAt };
  if (type === ReportTarget.WORK) await tx.work.update({ where: { id }, data });
  if (type === ReportTarget.CHAPTER) {
    await tx.chapter.update({ where: { id }, data });
  }
  if (type === ReportTarget.COMMENT) {
    await tx.comment.update({ where: { id }, data });
  }
  if (type === ReportTarget.RATING) {
    await tx.rating.update({ where: { id }, data });
  }
  if (type === ReportTarget.LIST) {
    await tx.readingList.update({ where: { id }, data });
  }
}

export function notifyDecision(tx: Tx, actionId: string, userId: string) {
  return tx.notification.create({
    data: {
      userId,
      type: NotificationType.MODERATION,
      key: `moderation:${actionId}`,
      actionId,
    },
  });
}

/** Okurun gördüğü sayfaları, listeleri ve rafları tazeler. */
export async function expireTarget(
  found: Found,
  type: ReportTarget,
  ownerId: string,
) {
  if (found.workId) {
    // Gizlenen eser ya da bölümün görselleri CDN'de de kalmasın.
    if (type === ReportTarget.WORK || type === ReportTarget.CHAPTER) {
      await purgeWorkPages([found.workId]);
    }
    await refreshListings([found.workId]);
    await expireWorks({ id: found.workId });
    if (type === ReportTarget.RATING) expireRating(found.workId);
  }
  expireShelves();
  if (type === ReportTarget.USER) {
    const works = await db.work.findMany({
      where: { authorId: ownerId },
      select: { id: true },
    });
    await purgeWorkPages(works.map(({ id }) => id));
    expireAuthor(ownerId);
    await refreshAuthorListings(ownerId);
  }
}

export async function decide(
  moderator: Staff,
  target: Target,
  { kind, days, note }: DecisionInput,
): Promise<ActionResult> {
  const found = await findTarget(target, null);
  const fallback = await db.report.findFirst({
    where: { targetType: target.type, targetId: target.id },
    select: { ownerId: true },
  });
  const ownerId = found?.ownerId ?? fallback?.ownerId;
  if (!ownerId) return NOT_FOUND;
  const owner = await db.user.findUnique({
    where: { id: ownerId },
    select: { id: true, role: true },
  });
  if (!owner || !canModerate(moderator, owner)) return FORBIDDEN;
  // Silinmiş içerik kaldırılamaz, kullanıcı hesabı "kaldırılmaz", kapatılır.
  if (kind === ModerationKind.REMOVE && (!found || target.type === "USER")) {
    return failure(400, "INVALID_INPUT");
  }

  const now = new Date();
  let restored = false;
  const until =
    kind === ModerationKind.MUTE && days
      ? new Date(now.getTime() + days * DAY)
      : null;
  await db.$transaction(async (tx) => {
    if (kind === ModerationKind.REMOVE) await setHidden(tx, target, now);
    // Otomatik gizlenen içerik, şikâyet yersizse geri gelir.
    if (kind === ModerationKind.REJECT && found?.hiddenAt) {
      const last = await tx.moderationAction.findFirst({
        where: { targetType: target.type, targetId: target.id },
        orderBy: { createdAt: "desc" },
        select: { kind: true },
      });
      if (last?.kind === ModerationKind.AUTO_HIDDEN) {
        await setHidden(tx, target, null);
        restored = true;
      }
    }
    if (until) {
      await tx.user.update({
        where: { id: ownerId },
        data: { mutedUntil: until },
      });
    }
    if (kind === ModerationKind.BAN) {
      await tx.user.update({
        where: { id: ownerId },
        data: { status: UserStatus.SUSPENDED },
      });
      await tx.session.deleteMany({ where: { userId: ownerId } });
    }
    const action = await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        kind,
        targetType: target.type,
        targetId: target.id,
        userId: ownerId,
        note,
        until,
      },
      select: { id: true },
    });
    await tx.report.updateMany({
      where: {
        targetType: target.type,
        targetId: target.id,
        status: ReportStatus.OPEN,
      },
      data: {
        status:
          kind === ModerationKind.REJECT
            ? ReportStatus.REJECTED
            : ReportStatus.RESOLVED,
        closedAt: now,
        closedById: moderator.id,
      },
    });
    if (kind !== ModerationKind.REJECT) {
      await notifyDecision(tx, action.id, ownerId);
    }
  });
  log.info("moderation.decided", {
    moderatorId: moderator.id,
    kind,
    targetType: target.type,
    targetId: target.id,
  });
  if (
    found &&
    (kind === ModerationKind.REMOVE || kind === ModerationKind.BAN || restored)
  ) {
    await expireTarget(
      found,
      kind === "BAN" ? ReportTarget.USER : target.type,
      ownerId,
    );
  }
  return success;
}

// ---------------------------------------------------------------- itiraz

const APPEALABLE: ModerationKind[] = [
  ModerationKind.REMOVE,
  ModerationKind.WARN,
  ModerationKind.MUTE,
  ModerationKind.BAN,
  ModerationKind.COPYRIGHT_REMOVED,
];

/** Kişinin hakkındaki kararlar ve itiraz durumları. */
export async function listOwnDecisions(userId: string) {
  const actions = await db.moderationAction.findMany({
    where: {
      userId,
      kind: { notIn: [ModerationKind.REJECT, ModerationKind.AUTO_HIDDEN] },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      kind: true,
      note: true,
      until: true,
      createdAt: true,
      appeal: { select: { status: true } },
    },
  });
  return actions.map(({ createdAt, until, appeal, ...rest }) => ({
    ...rest,
    date: formatDateTime(createdAt),
    until: until && formatDateTime(until),
    appeal: appeal?.status ?? null,
    canAppeal: !appeal && APPEALABLE.includes(rest.kind),
  }));
}

/** Kapatılan hesap giriş yapamaz; bu yol yalnızca açık hesaplar içindir. */
export async function appeal(
  userId: string,
  actionId: string,
  text: string,
): Promise<ActionResult> {
  const limit = { window: 60 * 60, max: 10 };
  if (!(await consumeRateLimit(`appeal:${userId}`, limit)).allowed) {
    return failure(429);
  }
  const action = await db.moderationAction.findFirst({
    where: { id: actionId, userId, kind: { in: APPEALABLE } },
    select: { id: true },
  });
  if (!action) return NOT_FOUND;
  const { count } = await db.appeal.createMany({
    data: [{ actionId, userId, text }],
    skipDuplicates: true,
  });
  return count ? success : failure(409, "ALREADY_APPEALED");
}

export async function listAppeals() {
  const appeals = await db.appeal.findMany({
    where: { status: AppealStatus.OPEN },
    orderBy: { createdAt: "asc" },
    take: QUEUE_SIZE,
    select: {
      id: true,
      text: true,
      createdAt: true,
      user: { select: { name: true, username: true } },
      action: {
        select: {
          kind: true,
          note: true,
          targetType: true,
          targetId: true,
          createdAt: true,
          moderatorId: true,
          moderator: { select: { name: true } },
        },
      },
    },
  });
  return appeals.map(({ createdAt, action, ...rest }) => ({
    ...rest,
    date: formatDateTime(createdAt),
    action: { ...action, date: formatDateTime(action.createdAt) },
  }));
}

/** Kabulde karar geri alınır. Kararı veren moderatör sonuçlandıramaz. */
export async function decideAppeal(
  moderator: Staff,
  appealId: string,
  { decision, note }: AppealDecisionInput,
): Promise<ActionResult> {
  const found = await db.appeal.findFirst({
    where: { id: appealId, status: AppealStatus.OPEN },
    select: {
      userId: true,
      action: {
        select: {
          id: true,
          kind: true,
          moderatorId: true,
          targetType: true,
          targetId: true,
          user: { select: { id: true, role: true } },
        },
      },
    },
  });
  const appellant = found?.action.user;
  if (!found || !appellant) return NOT_FOUND;
  const { action } = found;
  if (action.moderatorId === moderator.id && moderator.role !== Role.ADMIN) {
    return failure(403, "SAME_MODERATOR");
  }
  if (!canModerate(moderator, appellant)) return FORBIDDEN;

  const isAccepted = decision === "accept";
  const target =
    action.targetType && action.targetId
      ? { type: action.targetType, id: action.targetId }
      : null;
  const now = new Date();
  const decided = await db.$transaction(async (tx) => {
    const { count } = await tx.appeal.updateMany({
      where: { id: appealId, status: AppealStatus.OPEN },
      data: {
        status: isAccepted ? AppealStatus.ACCEPTED : AppealStatus.REJECTED,
        decidedAt: now,
        decidedById: moderator.id,
      },
    });
    // Aynı anda iki moderatör karar verdiyse ikincisi bir şey yapmaz.
    if (count === 0) return false;
    if (isAccepted) {
      const isRemoval =
        action.kind === ModerationKind.REMOVE ||
        action.kind === ModerationKind.COPYRIGHT_REMOVED;
      if (isRemoval && target) await setHidden(tx, target, null);
      if (action.kind === ModerationKind.COPYRIGHT_REMOVED) {
        await tx.copyrightClaim.updateMany({
          where: { actionId: action.id },
          data: { status: "RESTORED" },
        });
      }
      if (action.kind === ModerationKind.MUTE) {
        await tx.user.update({
          where: { id: found.userId },
          data: { mutedUntil: null },
        });
      }
      if (action.kind === ModerationKind.BAN) {
        await tx.user.update({
          where: { id: found.userId },
          data: { status: UserStatus.ACTIVE },
        });
      }
    }
    const created = await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        kind: isAccepted
          ? ModerationKind.APPEAL_ACCEPTED
          : ModerationKind.APPEAL_REJECTED,
        targetType: action.targetType,
        targetId: action.targetId,
        userId: found.userId,
        appealedId: action.id,
        note,
      },
      select: { id: true },
    });
    await notifyDecision(tx, created.id, found.userId);
    return true;
  });
  if (!decided) return NOT_FOUND;
  // Karşı bildirim kabul edildi: hak sahibi olduğunu söyleyen kişi haber alır.
  if (isAccepted && action.kind === ModerationKind.COPYRIGHT_REMOVED) {
    await mailClaimant(action.id, "restored", note);
  }
  if (isAccepted && target) {
    const restored = await findTarget(target, null);
    if (restored) {
      await expireTarget(
        restored,
        action.kind === ModerationKind.BAN ? ReportTarget.USER : target.type,
        found.userId,
      );
    }
  }
  return success;
}

/** Moderatör menüsündeki sayı. */
export async function countOpen() {
  const [reports, appeals] = await Promise.all([
    db.report.groupBy({
      by: ["targetType", "targetId"],
      where: { status: ReportStatus.OPEN },
    }),
    db.appeal.count({ where: { status: AppealStatus.OPEN } }),
  ]);
  return { reports: reports.length, appeals };
}
