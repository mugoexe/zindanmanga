import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { istanbulDay } from "@/lib/reading-streak";
import { log } from "@/lib/log";
import { redis } from "@/lib/redis";

// Okurken kalınan yer saniyeler içinde defalarca değişir. Önce Redis'e yazılır,
// veritabanına toplu aktarılır. Kayıt Redis'ten ancak veritabanına yazıldıktan
// sonra silinir: aktarım yarıda kalırsa bir sonraki tur baştan yapar.

const USERS = "progress:users";
const key = (userId: string) => `progress:user:${userId}`;
const BATCH = 100;

const placeSchema = z.object({
  chapterId: z.uuid(),
  position: z.int(),
  /** Okunduğu an (ms). Eski kayıt yenisinin üstüne yazılmasın diye tutulur. */
  at: z.int(),
});

export type Place = z.output<typeof placeSchema>;
type Row = Place & { userId: string; workId: string };

export async function bufferPlaces(
  userId: string,
  places: ({ workId: string } & Place)[],
): Promise<void> {
  if (places.length === 0) return;
  const fields = places.flatMap(({ workId, ...place }) => [
    workId,
    JSON.stringify(place),
  ]);
  const results = await redis
    .multi()
    .hset(key(userId), ...fields)
    .sadd(USERS, userId)
    .exec();
  if (!results) throw new Error("Redis işlemi tamamlanamadı.");
  for (const [error] of results) if (error) throw error;
}

// Aktarım sürerken okur ilerlediyse değer değişmiştir, o kayıt silinmez.
const CLEAR_SAVED = `
for i = 2, #ARGV, 2 do
  if redis.call('HGET', KEYS[1], ARGV[i]) == ARGV[i + 1] then
    redis.call('HDEL', KEYS[1], ARGV[i])
  end
end
if redis.call('EXISTS', KEYS[1]) == 0 then
  redis.call('SREM', KEYS[2], ARGV[1])
end`;

async function writeRows(rows: Row[]): Promise<void> {
  const data = rows.map(({ at, ...row }) => ({
    ...row,
    updatedAt: new Date(at),
  }));
  // Okuma serisi için yalnızca gün tutulur (saat ve eser değil). Misafirken
  // okunanların zamanı cihazdan gelir; geriye dönük seri yazılamasın diye son
  // iki günden eskisi sayılmaz.
  const since = Date.now() - 2 * 24 * 60 * 60 * 1000;
  const days = [
    ...new Map(
      rows
        .filter(({ at }) => at >= since)
        .map(({ userId, at }) => {
          const day = istanbulDay(new Date(at));
          return [`${userId}:${day.getTime()}`, { userId, day }];
        }),
    ).values(),
  ];
  await db.$transaction([
    db.readingDay.createMany({ data: days, skipDuplicates: true }),
    db.readingProgress.createMany({ data, skipDuplicates: true }),
    ...data.map(({ userId, workId, chapterId, position, updatedAt }) =>
      db.readingProgress.updateMany({
        where: { userId, workId, updatedAt: { lt: updatedAt } },
        data: { chapterId, position, updatedAt },
      }),
    ),
  ]);
}

/** Silinmiş kullanıcı veya bölüm: yazılacak yer kalmamıştır. */
const isOrphan = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === "P2003";

async function saveRows(rows: Row[]): Promise<void> {
  try {
    await writeRows(rows);
  } catch (error) {
    if (!isOrphan(error)) throw error;
    // Tek bozuk kayıt bütün grubu durdurmasın.
    for (const row of rows) {
      await writeRows([row]).catch((rowError: unknown) => {
        if (!isOrphan(rowError)) throw rowError;
      });
    }
  }
}

function readPlace(json: string): Place | undefined {
  try {
    return placeSchema.safeParse(JSON.parse(json)).data;
  } catch {
    return undefined;
  }
}

function toRows(userId: string, saved: Record<string, string>): Row[] {
  return Object.entries(saved).flatMap(([workId, json]) => {
    const place = readPlace(json);
    return place ? [{ userId, workId, ...place }] : [];
  });
}

async function flushUsers(userIds: string[]): Promise<number> {
  const pending = await Promise.all(
    userIds.map(async (userId) => ({
      userId,
      saved: await redis.hgetall(key(userId)),
    })),
  );
  const rows = pending.flatMap(({ userId, saved }) => toRows(userId, saved));
  for (let i = 0; i < rows.length; i += BATCH) {
    await saveRows(rows.slice(i, i + BATCH));
  }
  await Promise.all(
    pending.map(({ userId, saved }) =>
      redis.eval(
        CLEAR_SAVED,
        2,
        key(userId),
        USERS,
        userId,
        ...Object.entries(saved).flat(),
      ),
    ),
  );
  return rows.length;
}

/** Worker çağırır: bekleyen herkesi aktarır, aktarılan kayıt sayısını döner. */
export async function flushAllProgress(): Promise<number> {
  let count = 0;
  let cursor = "0";
  do {
    const [next, userIds] = await redis.sscan(USERS, cursor, "COUNT", BATCH);
    cursor = next;
    if (userIds.length > 0) count += await flushUsers(userIds);
  } while (cursor !== "0");
  return count;
}

/**
 * Kalınan yeri okuyan her işlemden önce çağrılır, böylece okuma tarafı yalnızca
 * veritabanına bakar. Redis kapalıysa sayfa yine açılır, yer biraz eski kalır.
 */
export async function flushProgress(userId: string): Promise<void> {
  try {
    if (await redis.exists(key(userId))) await flushUsers([userId]);
  } catch (error) {
    log.warn("progress.flush_failed", { error });
  }
}
