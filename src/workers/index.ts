import { Queue, Worker } from "bullmq";
import { ChapterStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log, routeConsoleToLog } from "@/lib/log";
import { internalToken } from "@/lib/security/internal-token";
import { redis } from "@/lib/redis";
import { purgeClosedAccounts } from "@/server/account";
import { cleanPendingPages } from "@/server/chapter-pages";
import { publishDueChapters } from "@/server/chapters";
import {
  processUploadedPages,
  purgeStorageGarbage,
} from "@/server/page-processing";
import { applyRetention } from "@/server/retention";
import { sendDigests } from "@/server/digest";
import {
  announceChapters,
  deleteOldNotifications,
} from "@/server/notifications";
import { refreshAllListings } from "@/server/listings";
import { flushViews } from "@/server/views";
import { flushAllProgress } from "@/server/progress-buffer";
import { expirePendingOrders } from "@/server/payments";
import { expirePendingPurchases } from "@/server/token-purchases";
import { remindPremiumEnding } from "@/server/premium";
import { countEvent } from "@/lib/event-counter";
import {
  runBackupCheck,
  runOpsCheck,
  runRestoreDrillCheck,
  runUsageCheck,
} from "@/server/ops-check";

// Web sunucusundan ayrı süreç: `pnpm worker` (geliştirmede `pnpm worker:dev`).
// Zamanlanan yayınların kaynağı veritabanıdır. Kuyruk yalnızca "şimdi bak" der,
// bu yüzden Redis boşalsa da hiçbir yayın kaybolmaz, en fazla gecikir.

const QUEUE = "zindan";
const PUBLISH_DUE = "publish-due";
const FLUSH_PROGRESS = "flush-progress";
const FLUSH_VIEWS = "flush-views";
const connection = { url: env.REDIS_URL, maxRetriesPerRequest: null };

if (env.NODE_ENV === "production") routeConsoleToLog();

/** Önbellek site sürecindedir. Ulaşılamazsa sayfa birkaç dakikada yenilenir. */
async function refreshPages(workIds: string[]): Promise<void> {
  try {
    const response = await fetch(new URL("/api/internal/works", env.AUTH_URL), {
      method: "POST",
      headers: {
        authorization: `Bearer ${internalToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ workIds: [...new Set(workIds)] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Yanıt ${response.status}`);
  } catch (error) {
    log.warn("chapter.refresh_failed", { error });
  }
}

async function publishDue(): Promise<void> {
  const workIds = await publishDueChapters();
  if (workIds.length === 0) return;
  log.info("chapter.published_on_schedule", { count: workIds.length });
  await refreshPages(workIds);
}

async function flushDue(): Promise<void> {
  const count = await flushAllProgress();
  if (count > 0) log.info("progress.flushed", { count });
}

async function flushViewsDue(): Promise<void> {
  const count = await flushViews();
  if (count > 0) log.info("views.flushed", { count });
}

async function announceDue(): Promise<void> {
  const count = await announceChapters();
  if (count > 0) log.info("notification.chapters_announced", { count });
}

async function digestDue(): Promise<void> {
  const count = await sendDigests(new Date());
  if (count > 0) log.info("notification.digests_sent", { count });
}

async function cleanNotifications(): Promise<void> {
  const count = await deleteOldNotifications(new Date());
  if (count > 0) log.info("notification.old_deleted", { count });
}

async function refreshListingsDue(): Promise<void> {
  const count = await refreshAllListings(new Date());
  if (count > 0) log.info("listing.refreshed", { count });
}

async function purgeAccountsDue(): Promise<void> {
  const count = await purgeClosedAccounts(new Date());
  if (count > 0) log.info("account.purged_batch", { count });
}

async function cleanPagesDue(): Promise<void> {
  const count = await cleanPendingPages(new Date());
  if (count > 0) log.info("page.pending_cleaned", { count });
}

/**
 * Bir turda kuyruk bitene veya süre dolana dek sürer: bir sayfa yaklaşık
 * 2 saniye tutar, tek parti beklemeyle 60 sayfa 5 dakikayı bulurdu.
 */
const PAGE_BUDGET = 12_000;

async function processPagesDue(): Promise<void> {
  const touched = new Set<string>();
  const started = Date.now();
  let count = 0;
  while (Date.now() - started < PAGE_BUDGET) {
    const done = await processUploadedPages(new Date(), touched);
    if (done === 0) break;
    count += done;
  }
  if (count === 0) return;
  log.info("page.processed_batch", { count });
  // Yayındaki bölüme eklenen sayfa okurun önüne hemen gelsin.
  const live = await db.chapter.findMany({
    where: { id: { in: [...touched] }, status: ChapterStatus.PUBLISHED },
    select: { workId: true },
  });
  if (live.length > 0) await refreshPages(live.map(({ workId }) => workId));
}

async function purgeFilesDue(): Promise<void> {
  const count = await purgeStorageGarbage();
  if (count > 0) log.info("storage.purged", { count });
}

async function expireOrdersDue(): Promise<void> {
  const count = await expirePendingOrders(new Date());
  if (count > 0) log.info("order.expired_batch", { count });
  const purchases = await expirePendingPurchases(new Date());
  if (purchases > 0) log.info("tokens.expired_batch", { count: purchases });
}

async function premiumRemindersDue(): Promise<void> {
  await remindPremiumEnding(new Date());
}

async function opsCheckDue(): Promise<void> {
  await runOpsCheck(queue);
}

async function usageDue(): Promise<void> {
  await runUsageCheck();
}

async function backupCheckDue(): Promise<void> {
  await runBackupCheck();
}

async function restoreDrillDue(): Promise<void> {
  await runRestoreDrillCheck();
}

async function retentionDue(): Promise<void> {
  const counts = await applyRetention(new Date());
  log.info("retention.applied", counts);
}

const HALF_MINUTE = 30_000;
const QUARTER_MINUTE = 15_000;
const FIVE_MINUTES = 5 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const JOBS: Record<string, { run: () => Promise<void>; every: number }> = {
  [PUBLISH_DUE]: { run: publishDue, every: HALF_MINUTE },
  [FLUSH_PROGRESS]: { run: flushDue, every: HALF_MINUTE },
  [FLUSH_VIEWS]: { run: flushViewsDue, every: HALF_MINUTE },
  "announce-chapters": { run: announceDue, every: HALF_MINUTE },
  "send-digests": { run: digestDue, every: HALF_MINUTE },
  "refresh-listings": { run: refreshListingsDue, every: HOUR },
  "clean-notifications": { run: cleanNotifications, every: DAY },
  "purge-accounts": { run: purgeAccountsDue, every: HOUR },
  retention: { run: retentionDue, every: DAY },
  "premium-reminders": { run: premiumRemindersDue, every: HOUR },
  "clean-pages": { run: cleanPagesDue, every: HOUR },
  "process-pages": { run: processPagesDue, every: QUARTER_MINUTE },
  "purge-files": { run: purgeFilesDue, every: FIVE_MINUTES },
  "expire-orders": { run: expireOrdersDue, every: FIVE_MINUTES },
  "ops-check": { run: opsCheckDue, every: FIVE_MINUTES },
  "ops-usage": { run: usageDue, every: DAY },
  "ops-backup": { run: backupCheckDue, every: HOUR },
  "ops-restore-drill": { run: restoreDrillDue, every: DAY },
};

const queue = new Queue(QUEUE, { connection });
const worker = new Worker(
  QUEUE,
  async ({ name }) => {
    const job = JOBS[name];
    if (!job) throw new Error(`Bilinmeyen iş: ${name}`);
    await job.run();
  },
  // Görsel işleme uzun sürer; zamanlanmış yayınlar onu beklemesin.
  { connection, concurrency: 2 },
);

queue.on("error", (error) => log.error("queue.failed", { error }));
worker.on("error", (error) => log.error("worker.failed", { error }));
worker.on("failed", (job, error) => {
  log.error("job.failed", { job: job?.name, error });
  void countEvent("job_failed");
});

for (const [name, { every }] of Object.entries(JOBS)) {
  await queue.upsertJobScheduler(
    name,
    { every },
    { name, opts: { removeOnComplete: true, removeOnFail: 100 } },
  );
}
log.info("worker.started");

async function stop(): Promise<void> {
  // Süren işin bitmesini bekler.
  await worker.close();
  await queue.close();
  redis.disconnect();
  await db.$disconnect();
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
