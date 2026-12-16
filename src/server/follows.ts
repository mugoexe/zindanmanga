import { UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import { notifyFollower } from "@/server/notifications";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";

export interface FollowTarget {
  kind: "work" | "author";
  id: string;
}

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;

const active = { status: UserStatus.ACTIVE, deletedAt: null };

const key = (userId: string, { kind, id }: FollowTarget) =>
  kind === "work" ? { userId, workId: id } : { userId, authorId: id };

/** Kapatılmış hesaplar sayılmaz. */
export function countFollowers(authorId: string): Promise<number> {
  return db.follow.count({ where: { authorId, user: active } });
}

export async function isFollowing(
  userId: string,
  target: FollowTarget,
): Promise<boolean> {
  return (await db.follow.count({ where: key(userId, target) })) > 0;
}

/** Kişi kendini ve kendi eserini takip edemez. */
async function exists(user: Reader, { kind, id }: FollowTarget) {
  const count =
    kind === "work"
      ? await db.work.count({
          where: { id, authorId: { not: user.id }, ...visibleWork(user) },
        })
      : await db.user.count({
          where: {
            id,
            username: { not: null },
            NOT: { id: user.id },
            ...active,
          },
        });
  return count > 0;
}

export async function follow(
  user: Reader,
  target: FollowTarget,
): Promise<ActionResult> {
  const limit = { window: 60, max: 30 };
  if (!(await consumeRateLimit(`follow:${user.id}`, limit)).allowed) {
    return failure(429);
  }
  if (!(await exists(user, target))) return failure(404, "NOT_FOUND");
  await db.$transaction(async (tx) => {
    const { count } = await tx.follow.createMany({
      data: [key(user.id, target)],
      skipDuplicates: true,
    });
    if (count > 0 && target.kind === "author") {
      await notifyFollower(tx, { userId: target.id, actorId: user.id });
    }
  });
  return success;
}

/** Eser yayından kalkmış olsa da takip bırakılabilir. */
export async function unfollow(
  userId: string,
  target: FollowTarget,
): Promise<ActionResult> {
  await db.follow.deleteMany({ where: key(userId, target) });
  return success;
}
