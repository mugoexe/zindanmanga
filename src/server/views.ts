import { createHmac } from "node:crypto";
import { ChapterStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { turkeyDate } from "@/lib/format-date";
import { redis } from "@/lib/redis";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import type { CurrentUser } from "@/lib/session";
import { visibleWork } from "@/server/reading";
import { failure, success, type ActionResult } from "@/server/result";

// Görüntülenme sayımı. Aynı okur aynı bölümde günde bir kez sayılır. Kimin
// okuduğu yalnızca Redis'te, geri çevrilemeyen günlük bir özetle ve en fazla
// bir gün durur. Veritabanına sadece toplam geçer.

const DAY = 24 * 60 * 60;
const PENDING = "views:pending";
const FLUSHING = "views:flushing";
const LOCK = "views:lock";
const BOT = /bot|crawler|spider|preview/i;

type Reader = Pick<CurrentUser, "id" | "adultConfirmedAt">;

/** Özet her gün değişir, günler arasında aynı kişi eşleştirilemez. */
function visitorHash(user: Reader | null, headers: Headers): string {
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const visitor = user
    ? `user:${user.id}`
    : `guest:${ip}:${headers.get("user-agent") ?? ""}`;
  return createHmac("sha256", env.AUTH_SECRET)
    .update(`zindan:view:${turkeyDate(new Date())}:${visitor}`)
    .digest("base64url");
}

export async function countView(
  user: Reader | null,
  chapterId: string,
  headers: Headers,
): Promise<ActionResult> {
  if (BOT.test(headers.get("user-agent") ?? "")) return success;
  const visitor = visitorHash(user, headers);
  const limit = { window: 60, max: 60 };
  if (!(await consumeRateLimit(`view:${visitor}`, limit)).allowed) {
    return failure(429);
  }

  const chapter = await db.chapter.findFirst({
    where: {
      id: chapterId,
      status: ChapterStatus.PUBLISHED,
      deletedAt: null,
      work: visibleWork(user ?? { adultConfirmedAt: null }),
    },
    select: { work: { select: { authorId: true } } },
  });
  // Yazarın kendi ziyareti sayılmaz.
  if (!chapter || chapter.work.authorId === user?.id) return success;

  const seen = `views:seen:${chapterId}:${visitor}`;
  const isNew = await redis.set(seen, "1", "EX", DAY, "NX");
  if (isNew) await redis.hincrby(PENDING, chapterId, 1);
  return success;
}

async function saveCounts(counts: Map<string, number>): Promise<void> {
  // Bu arada silinmiş bölüm varsa atlanır.
  const chapters = await db.chapter.findMany({
    where: { id: { in: [...counts.keys()] } },
    select: { id: true, workId: true },
  });
  const day = new Date(turkeyDate(new Date()));
  const byWork = new Map<string, number>();
  for (const { id, workId } of chapters) {
    byWork.set(workId, (byWork.get(workId) ?? 0) + (counts.get(id) ?? 0));
  }
  await db.$transaction([
    ...chapters.map(({ id, workId }) => {
      const count = counts.get(id) ?? 0;
      return db.chapterView.upsert({
        where: { chapterId: id },
        create: { chapterId: id, workId, count },
        update: { count: { increment: count } },
      });
    }),
    // Popülerlik için günlük toplam.
    ...[...byWork].map(([workId, count]) =>
      db.workViewDay.upsert({
        where: { workId_day: { workId, day } },
        create: { workId, day, count },
        update: { count: { increment: count } },
      }),
    ),
  ]);
}

/**
 * Worker çağırır: biriken sayıları toplu yazar. Sayaç önce kenara alınır, o
 * sırada gelenler yeni sayaca düşer. Yazma başarısızsa kenardaki sayaç durur
 * ve sonraki turda yeniden denenir.
 */
export async function flushViews(): Promise<number> {
  // İki worker aynı sayacı iki kez yazmasın.
  if (!(await redis.set(LOCK, "1", "EX", 5 * 60, "NX"))) return 0;
  try {
    if (!(await redis.exists(FLUSHING))) {
      if (!(await redis.exists(PENDING))) return 0;
      await redis.rename(PENDING, FLUSHING);
    }
    const saved = Object.entries(await redis.hgetall(FLUSHING));
    const counts = new Map(saved.map(([id, count]) => [id, Number(count)]));
    await saveCounts(counts);
    await redis.del(FLUSHING);
    return [...counts.values()].reduce((sum, count) => sum + count, 0);
  } finally {
    await redis.del(LOCK);
  }
}
