import { db } from "@/lib/db";
import { redis } from "@/lib/redis";

const TIMEOUT = 3000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), TIMEOUT),
    ),
  ]);
}

async function passes(check: () => Promise<unknown>): Promise<boolean> {
  try {
    await withTimeout(check());
    return true;
  } catch {
    return false;
  }
}

export interface Health {
  ok: boolean;
  database: boolean;
  redis: boolean;
}

/** Veritabanı ve Redis yanıt veriyor mu. Ayrıntı ve hata metni dönmez. */
export async function checkHealth(): Promise<Health> {
  const [database, cache] = await Promise.all([
    passes(() => db.siteSetting.findFirst({ select: { key: true } })),
    passes(() => redis.ping()),
  ]);
  return { ok: database && cache, database, redis: cache };
}
