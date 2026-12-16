import { Queue, Worker } from "bullmq";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log, routeConsoleToLog } from "@/lib/log";
import { internalToken } from "@/lib/security/internal-token";
import { publishDueChapters } from "@/server/chapters";

// Web sunucusundan ayrı süreç: `pnpm worker` (geliştirmede `pnpm worker:dev`).
// Zamanlanan yayınların kaynağı veritabanıdır. Kuyruk yalnızca "şimdi bak" der,
// bu yüzden Redis boşalsa da hiçbir yayın kaybolmaz, en fazla gecikir.

const QUEUE = "zindan";
const PUBLISH_DUE = "publish-due";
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

const queue = new Queue(QUEUE, { connection });
const worker = new Worker(
  QUEUE,
  async ({ name }) => {
    if (name !== PUBLISH_DUE) throw new Error(`Bilinmeyen iş: ${name}`);
    const workIds = await publishDueChapters();
    if (workIds.length === 0) return;
    log.info("chapter.published_on_schedule", { count: workIds.length });
    await refreshPages(workIds);
  },
  { connection },
);

queue.on("error", (error) => log.error("queue.failed", { error }));
worker.on("error", (error) => log.error("worker.failed", { error }));
worker.on("failed", (job, error) =>
  log.error("job.failed", { job: job?.name, error }),
);

await queue.upsertJobScheduler(
  PUBLISH_DUE,
  { every: 30_000 },
  { name: PUBLISH_DUE, opts: { removeOnComplete: true, removeOnFail: 100 } },
);
log.info("worker.started");

async function stop(): Promise<void> {
  // Süren işin bitmesini bekler.
  await worker.close();
  await queue.close();
  await db.$disconnect();
  process.exit(0);
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
