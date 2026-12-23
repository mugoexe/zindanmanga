import { statfs } from "node:fs/promises";
import { backupClient, listBackupDumps } from "@/lib/backup-store";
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

export type AlertKey =
  keyof Metrics | "storageBytes" | "backupAgeHours" | "restoreDrillDays";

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
// Yönetim panelindeki işletim durumu kartı için son ölçümler (src/server/ops-status.ts).
export const METRICS_SNAPSHOT = "ops:status:metrics";
export const BACKUP_SNAPSHOT = "ops:status:backup";
const SNAPSHOT_SECONDS = 2 * 24 * 60 * 60;

async function saveSnapshot(key: string, value: object): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(value), "EX", SNAPSHOT_SECONDS);
  } catch (error) {
    // Kart için; denetimi düşürmez.
    log.error("ops.snapshot_failed", { key, error });
  }
}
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
  if (key === "backupAgeHours" && value === null) return t.backupMissing;
  if (key === "restoreDrillDays" && value === null) return t.restoreDrillFailed;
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
  await saveSnapshot(METRICS_SNAPSHOT, { at: now.toISOString(), metrics });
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

/**
 * Kovadaki en yeni yedeğin zamanı. Kova tanımlı değilse `undefined`
 * (denetim kapalı), kovada yedek yoksa `null`.
 */
export async function latestBackupAt(): Promise<Date | null | undefined> {
  if (
    !env.BACKUP_S3_ENDPOINT ||
    !env.BACKUP_S3_BUCKET ||
    !env.BACKUP_S3_ACCESS_KEY ||
    !env.BACKUP_S3_SECRET_KEY
  ) {
    return undefined;
  }
  const config = {
    endpoint: env.BACKUP_S3_ENDPOINT,
    bucket: env.BACKUP_S3_BUCKET,
    accessKey: env.BACKUP_S3_ACCESS_KEY,
    secretKey: env.BACKUP_S3_SECRET_KEY,
    prefix: env.BACKUP_S3_PREFIX,
  };
  const dumps = await listBackupDumps(backupClient(config), config);
  return dumps.at(-1)?.LastModified ?? null;
}

/**
 * Saatte bir: gece yedeği sunucu dışına gitmiş mi. Cron sessizce durursa ya da
 * yükleme düşerse alarm verir. Kovaya ulaşılamaması da alarmdır. Döner: saat
 * cinsinden yaş, yedek yoksa null, denetim kapalıysa undefined.
 */
export async function runBackupCheck(
  now = new Date(),
  latest: () => Promise<Date | null | undefined> = latestBackupAt,
): Promise<number | null | undefined> {
  let at: Date | null | undefined;
  try {
    at = await latest();
  } catch (error) {
    log.error("ops.backup_unreachable", { error });
    at = null;
  }
  if (at === undefined) return undefined;
  const limit = env.BACKUP_MAX_AGE_HOURS;
  const ageHours =
    at === null
      ? null
      : Math.round(((now.getTime() - at.getTime()) / 3_600_000) * 10) / 10;
  log.info("ops.backup", { latest: at?.toISOString() ?? null, ageHours });
  await saveSnapshot(BACKUP_SNAPSHOT, { at: now.toISOString(), ageHours });
  if (ageHours === null || ageHours > limit) {
    await notifyAlerts([{ key: "backupAgeHours", value: ageHours, limit }]);
  }
  return ageHours;
}

// Aylık geri yükleme tatbikatının (scripts/db-restore-drill-offsite.sh) sonucu.
export const RESTORE_DRILL_KEY = "ops.restoreDrill";
/** Aylık tatbikat + birkaç gün pay. */
export const RESTORE_DRILL_MAX_DAYS = 35;

interface RestoreDrill {
  at: string;
  ok: boolean;
  detail: string;
}

function parseDrill(value: unknown): RestoreDrill | null {
  if (typeof value !== "object" || value === null) return null;
  const { at, ok, detail } = value as Record<string, unknown>;
  if (typeof at !== "string" || typeof ok !== "boolean") return null;
  return { at, ok, detail: typeof detail === "string" ? detail : "" };
}

/**
 * Tatbikat sonucunu yazar. Başarılıysa son başarılı tatbikatın zamanı
 * güncellenir; başarısızsa önceki başarılı zaman korunur ve alarm gider.
 */
export async function recordRestoreDrill(
  ok: boolean,
  detail: string,
  now = new Date(),
): Promise<void> {
  const previous = await db.siteSetting.findUnique({
    where: { key: RESTORE_DRILL_KEY },
  });
  const lastOk = parseDrill(previous?.value);
  const value = {
    at: ok ? now.toISOString() : lastOk?.ok ? lastOk.at : "",
    ok,
    detail: detail.slice(0, 500),
    triedAt: now.toISOString(),
  };
  await db.siteSetting.upsert({
    where: { key: RESTORE_DRILL_KEY },
    create: { key: RESTORE_DRILL_KEY, value },
    update: { value },
  });
  log[ok ? "info" : "error"]("ops.restore_drill", { ok, detail: value.detail });
  if (!ok) {
    await notifyAlerts([
      { key: "restoreDrillDays", value: null, limit: RESTORE_DRILL_MAX_DAYS },
    ]);
  }
}

/**
 * Günde bir: son başarılı tatbikat 35 günden eskiyse, son tatbikat
 * başarısızsa ya da hiç yapılmadıysa alarm. Sunucu dışı yedek tanımlı değilse
 * kapalı. Döner: son başarılı tatbikatın yaşı (gün), yoksa null.
 */
export async function runRestoreDrillCheck(
  now = new Date(),
): Promise<number | null | undefined> {
  if (!env.BACKUP_S3_BUCKET) return undefined;
  const row = await db.siteSetting.findUnique({
    where: { key: RESTORE_DRILL_KEY },
  });
  const drill = parseDrill(row?.value);
  const at = drill?.at ? new Date(drill.at) : null;
  const days =
    at && !Number.isNaN(at.getTime())
      ? Math.floor((now.getTime() - at.getTime()) / 86_400_000)
      : null;
  if (!drill?.ok || days === null) {
    await notifyAlerts([
      { key: "restoreDrillDays", value: null, limit: RESTORE_DRILL_MAX_DAYS },
    ]);
  } else if (days > RESTORE_DRILL_MAX_DAYS) {
    await notifyAlerts([
      { key: "restoreDrillDays", value: days, limit: RESTORE_DRILL_MAX_DAYS },
    ]);
  }
  return days;
}
