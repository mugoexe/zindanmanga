import { createHash } from "node:crypto";
import { redis } from "@/lib/redis";

export interface RateLimitRule {
  /** saniye */
  window: number;
  max: number;
}

const PREFIX = "rl:";

/** Bir denemeyi sayar. Sayma ve süre verme tek işlemde yapılır. */
export async function consumeRateLimit(
  key: string,
  { window, max }: RateLimitRule,
): Promise<{ allowed: boolean; retryAfter: number | null }> {
  const results = await redis
    .multi()
    .incr(PREFIX + key)
    .expire(PREFIX + key, window, "NX")
    .ttl(PREFIX + key)
    .exec();
  if (!results) throw new Error("Redis işlemi tamamlanamadı.");
  for (const [error] of results) if (error) throw error;

  const count = Number(results[0]?.[1]);
  const ttl = Number(results[2]?.[1]);
  return count <= max
    ? { allowed: true, retryAfter: null }
    : { allowed: false, retryAfter: Math.max(ttl, 1) };
}

export async function resetRateLimit(key: string): Promise<void> {
  await redis.del(PREFIX + key);
}

/** E-posta adresi Redis'te açık hâliyle durmasın diye özeti kullanılır. */
export function accountKey(action: string, email: string): string {
  const digest = createHash("sha256").update(email.trim().toLowerCase());
  return `${action}:${digest.digest("base64url")}`;
}
