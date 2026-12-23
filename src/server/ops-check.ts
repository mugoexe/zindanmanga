import { statfs } from "node:fs/promises";
import { PageStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { recentEvents } from "@/lib/event-counter";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { redis } from "@/lib/redis";
import tr from "@/messages/tr.json";

// İzleme eşikleri. Ayrıntı ve müdahale: docs/OPERATIONS.md, İzleme ve alarm.

export interface Metrics {
  /** Kuyrukta sırası gelmiş ama alınmamış iş. */
  queueWaiting: number;
  /** Son pencerede başarısız olan iş. */
  jobFailures: number;
  /** Yüklenmiş ama uzun süredir işlenmeyen sayfa. */
  pagesStuck: number;
  /** Diskin dolu oranı, 0 ile 1 arası. */
  diskUsedRatio: number;
  /** Son pencerede sunucu hatası veren istek. */
  requestErrors: number;
  /** Sağlık ucunun dışarıdan yanıt süresi; yanıt yoksa null. */
  healthMs: number | null;
}

export type AlertKey = keyof Metrics | "storageBytes";

export interface Alert {
  key: AlertKey;
  value: number | null;
  limit: number;
}

export const LIMITS: Record<keyof Metrics, number> = {
  queueWaiting: 50,
  jobFailures: 10,
  pagesStuck: 30,
  diskUsedRatio: 0.85,
  requestErrors: 25,
  healthMs: 2000,
};

export const WINDOW_MINUTES = 5;
const STUCK_AFTER = 15 * 60_000;
// Aynı alarm bir saat içinde ikinci kez gönderilmez.
const REPEAT_SECONDS = 60 * 60;
const t = tr.mail.ops;

/** Eşiği aşan ölçümler. Yanıt vermeyen sağlık ucu her zaman alarmdır. */
export function evaluateAlerts(
  metrics: Metrics,
  limits: Record<keyof Metrics, number> = LIMITS,
): Alert[] {
  const alerts: Alert[] = [];
  for (const key of Object.keys(limits) as (keyof Metrics)[]) {
    const value = metrics[key];
    const limit = limits[key];
    if (value === null || value > limit) alerts.push({ key, value, limit });
  }
  return alerts;
}

async function timeHealthOnce(): Promise<number | null> {
  const started = performance.now();
  try {
    const response = await fetch(new URL("/api/health", env.AUTH_URL), {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return Math.round(performance.now() - started);
  } catch {
    return null;
  }
}

const HEALTH_ATTEMPTS = 3;

/**
 * Kurulumda worker uygulamayla aynı anda yeniden başlar; ilk istek uygulama
 * dinlemeye başlamadan gelebilir. Tek düşen istek alarm sayılmaz.
 */
async function timeHealth(gapMs: number): Promise<number | null> {
  for (let attempt = 1; ; attempt++) {
    const ms = await timeHealthOnce();
    if (ms !== null || attempt === HEALTH_ATTEMPTS) return ms;
    await new Promise((resolve) => setTimeout(resolve, gapMs));
  }
}

async function diskUsedRatio(path = "/"): Promise<number> {
  const { blocks, bavail } = await statfs(path);
  return blocks === 0 ? 0 : 1 - bavail / blocks;
}

interface QueueCounts {
  getJobCounts(...types: "wait"[]): Promise<Record<string, number>>;
}

export async function collectMetrics(
  queue: QueueCounts,
  now = new Date(),
  healthGapMs = 5_000,
): Promise<Metrics> {
  const [counts, jobFailures, pagesStuck, disk, requestErrors, healthMs] =
    await Promise.all([
      queue.getJobCounts("wait"),
      recentEvents("job_failed", WINDOW_MINUTES, now),
      db.chapterPage.count({
        where: {
          status: { in: [PageStatus.UPLOADED, PageStatus.PROCESSING] },
          updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER) },
        },
      }),
      diskUsedRatio(),
      recentEvents("request_error", WINDOW_MINUTES, now),
      timeHealth(healthGapMs),
    ]);
  return {
    queueWaiting: counts.wait ?? 0,
    jobFailures,
    pagesStuck,
    diskUsedRatio: Math.round(disk * 1000) / 1000,
    requestErrors,
    healthMs,
  };
}

function describe({ key, value, limit }: Alert): string {
  if (key === "healthMs" && value === null) return t.healthDown;
  const show = (n: number) =>
    key === "diskUsedRatio"
      ? `%${Math.round(n * 100)}`
      : key === "storageBytes"
        ? `${(n / 1e9).toFixed(1)} GB`
        : String(n);
  return t.lines[key]
    .replace("{value}", show(value ?? 0))
    .replace("{limit}", show(limit));
}

/**
 * Yeni alarmları günlüğe yazar ve tanımlıysa ekibe e-postayla bildirir.
 * Bir saat içinde tekrarlanan alarm yeniden gönderilmez. Gönderilenleri döner.
 */
export async function notifyAlerts(alerts: Alert[]): Promise<Alert[]> {
  const fresh: Alert[] = [];
  for (const alert of alerts) {
    const set = await redis.set(
      `ops:alert:${alert.key}`,
      "1",
      "EX",
      REPEAT_SECONDS,
      "NX",
    );
    if (set === "OK") fresh.push(alert);
  }
  if (fresh.length === 0) return fresh;
  log.error("ops.alert", { alerts: fresh });
  if (env.OPS_ALERT_EMAIL) {
    try {
      await sendMail({
        to: env.OPS_ALERT_EMAIL,
        subject: t.subject.replace("{count}", String(fresh.length)),
        text: [...fresh.map(describe), "", t.footer].join("\n"),
      });
    } catch (error) {
      log.error("ops.alert_mail_failed", { error });
    }
  }
  return fresh;
}

/** Beş dakikada bir: ölçer, eşiği aşanları bildirir. */
export async function runOpsCheck(
  queue: QueueCounts,
  now = new Date(),
): Promise<Alert[]> {
  const metrics = await collectMetrics(queue, now);
  log.info("ops.metrics", { ...metrics });
  return notifyAlerts(evaluateAlerts(metrics));
}

export interface StorageUsage {
  pages: number;
  /** Yazarların yüklediği özgün sayfa dosyaları. İşlenmiş kopyalar hariç. */
  sourceBytes: number;
}

export async function getStorageUsage(): Promise<StorageUsage> {
  const { _count, _sum } = await db.chapterPage.aggregate({
    _count: { _all: true },
    _sum: { bytes: true },
  });
  return { pages: _count._all, sourceBytes: _sum.bytes ?? 0 };
}

/** Günde bir: depolama kullanımını yazar, bütçeyi aşınca bildirir. */
export async function runUsageCheck(): Promise<StorageUsage> {
  const usage = await getStorageUsage();
  log.info("ops.usage", { ...usage });
  const limit = env.STORAGE_BUDGET_GB * 1e9;
  if (usage.sourceBytes > limit) {
    await notifyAlerts([
      { key: "storageBytes", value: usage.sourceBytes, limit },
    ]);
  }
  return usage;
}
