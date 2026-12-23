import { redis } from "@/lib/redis";

// Dakikalık sayaçlar. Alarm denetimi son birkaç dakikayı toplar.
const MINUTE = 60_000;
const KEEP_SECONDS = 15 * 60;

export type CountedEvent = "request_error" | "job_failed";

const bucket = (event: CountedEvent, minute: number) =>
  `ops:count:${event}:${minute}`;

/** Olayı sayar. Redis kapalıysa sayaç düşer, isteği bozmaz. */
export async function countEvent(
  event: CountedEvent,
  now = new Date(),
): Promise<void> {
  const key = bucket(event, Math.floor(now.getTime() / MINUTE));
  try {
    await redis.multi().incr(key).expire(key, KEEP_SECONDS).exec();
  } catch {
    // Alarm sayacı isteğin sonucunu değiştirmez.
  }
}

/** Son `minutes` dakikadaki olay sayısı, içinde bulunulan dakika dahil. */
export async function recentEvents(
  event: CountedEvent,
  minutes: number,
  now = new Date(),
): Promise<number> {
  const current = Math.floor(now.getTime() / MINUTE);
  const keys = Array.from({ length: minutes }, (_, i) =>
    bucket(event, current - i),
  );
  const values = await redis.mget(...keys);
  return values.reduce((sum, value) => sum + Number(value ?? 0), 0);
}
