// Yönetim panelindeki işletim durumu kartı. Ölçümleri worker yazar
// (ops-check.ts, beş dakikada ve saatte bir); sayfa yalnızca okur, kovaya ya da
// diske gitmez. Eşikler alarmlarınkiyle aynıdır.

import { env } from "@/lib/env";
import { redis } from "@/lib/redis";
import { db } from "@/lib/db";
import {
  BACKUP_SNAPSHOT,
  LIMITS,
  METRICS_SNAPSHOT,
  RESTORE_DRILL_KEY,
  RESTORE_DRILL_MAX_DAYS,
  type Metrics,
} from "@/server/ops-check";

/** Worker ölçümü bundan eskiyse worker çalışmıyor sayılır (dakika). */
export const WORKER_STALE_MINUTES = 15;

export type OpsStatusKey =
  "worker" | keyof Metrics | "backupAgeHours" | "restoreDrillDays";

export interface OpsStatusRow {
  key: OpsStatusKey;
  /** Ölçülen değer; bilinmiyorsa null. */
  value: number | null;
  limit: number;
  ok: boolean;
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const minutesSince = (iso: string | undefined, now: Date) => {
  const at = iso ? new Date(iso).getTime() : Number.NaN;
  return Number.isNaN(at) ? null : Math.floor((now.getTime() - at) / 60_000);
};

export async function getOpsStatus(now = new Date()): Promise<OpsStatusRow[]> {
  const backupOn = Boolean(env.BACKUP_S3_BUCKET);
  const [metricsRaw, backupRaw, drillRow] = await Promise.all([
    redis.get(METRICS_SNAPSHOT),
    redis.get(BACKUP_SNAPSHOT),
    backupOn
      ? db.siteSetting.findUnique({ where: { key: RESTORE_DRILL_KEY } })
      : null,
  ]);
  const snapshot = parse<{ at: string; metrics: Metrics }>(metricsRaw);
  const age = minutesSince(snapshot?.at, now);
  const fresh = age !== null && age <= WORKER_STALE_MINUTES;
  const rows: OpsStatusRow[] = [
    { key: "worker", value: age, limit: WORKER_STALE_MINUTES, ok: fresh },
  ];

  // Eski ölçüm yanıltmasın: worker durmuşsa değerler bilinmiyor gösterilir.
  for (const key of Object.keys(LIMITS) as (keyof Metrics)[]) {
    const value = fresh && snapshot ? snapshot.metrics[key] : null;
    rows.push({
      key,
      value,
      limit: LIMITS[key],
      ok: value !== null && value <= LIMITS[key],
    });
  }

  if (backupOn) {
    const backup = parse<{ ageHours: number | null }>(backupRaw);
    const hours = backup?.ageHours ?? null;
    rows.push({
      key: "backupAgeHours",
      value: hours,
      limit: env.BACKUP_MAX_AGE_HOURS,
      ok: hours !== null && hours <= env.BACKUP_MAX_AGE_HOURS,
    });
    const drill = drillRow?.value as { at?: string; ok?: boolean } | null;
    const minutes = drill?.ok ? minutesSince(drill.at, now) : null;
    const days = minutes === null ? null : Math.floor(minutes / 1440);
    rows.push({
      key: "restoreDrillDays",
      value: days,
      limit: RESTORE_DRILL_MAX_DAYS,
      ok: days !== null && days <= RESTORE_DRILL_MAX_DAYS,
    });
  }
  return rows;
}
