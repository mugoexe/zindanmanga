import { Redis } from "ioredis";
import { env } from "@/lib/env";

const globalForRedis = globalThis as typeof globalThis & { redis?: Redis };

// Redis kapalıysa istekler uzun süre beklemeden hata alır.
export const redis =
  globalForRedis.redis ??
  new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });

if (env.NODE_ENV !== "production") globalForRedis.redis = redis;
