import { Queue, Worker } from "bullmq";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log, routeConsoleToLog } from "@/lib/log";
import { internalToken } from "@/lib/security/internal-token";
import { redis } from "@/lib/redis";
import { publishDueChapters } from "@/server/chapters";
import { flushViews } from "@/server/views";
import { flushAllProgress } from "@/server/progress-buffer";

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

const JOBS: Record<string, () => Promise<void>> = {
  [PUBLISH_DUE]: publishDue,
  [FLUSH_PROGRESS]: flushDue,
  [FLUSH_VIEWS]: flushViewsDue,
};

const queue = new Queue(QUEUE, { connection });
const worker = new Worker(
  QUEUE,
  async ({ name }) => {
    const job = JOBS[name];
    if (!job) throw new Error(`Bilinmeyen iş: ${name}`);
    await job();
  },
  { connection },
);

queue.on("error", (error) => log.error("queue.failed", { error }));
worker.on("error", (error) => log.error("worker.failed", { error }));
worker.on("failed", (job, error) =>
  log.error("job.failed", { job: job?.name, error }),
);

for (const name of Object.keys(JOBS)) {
  await queue.upsertJobScheduler(
    name,
    { every: 30_000 },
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
