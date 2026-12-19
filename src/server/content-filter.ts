import {
  ReportReason,
  ReportTarget,
  type FilterAction,
} from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { matchTerms, normalizeTerm, type Term } from "@/lib/content-filter";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { redis } from "@/lib/redis";
import { failure, success, type ActionResult } from "@/server/result";

// Liste bellekte tutulur. Her denetimde Redis'teki sürüm numarasına bakılır:
// liste değişince bütün süreçler bir sonraki denetimde yenisini okur.
const VERSION_KEY = "filter:version";
let cache: { version: string; terms: Term[] } | null = null;

async function loadTerms(): Promise<Term[]> {
  const version = (await redis.get(VERSION_KEY)) ?? "0";
  if (cache?.version === version) return cache.terms;
  const terms = await db.blockedTerm.findMany({
    select: { term: true, action: true },
  });
  cache = { version, terms };
  return terms;
}

async function bumpVersion(): Promise<void> {
  await redis.incr(VERSION_KEY);
  cache = null;
}

/** Metinlerde yasaklı ifade var mı. */
export async function checkTexts(
  texts: (string | null | undefined)[],
): Promise<"BLOCK" | "REVIEW" | null> {
  return matchTerms(
    texts.filter((text): text is string => Boolean(text)),
    await loadTerms(),
  );
}

export const BLOCKED = failure(400, "BLOCKED_TERMS");

/** Kimsenin şikâyet etmediği, filtrenin işaretlediği içerik kuyruğa düşer. */
export async function flagForReview(input: {
  type: ReportTarget;
  id: string;
  ownerId: string;
  snapshot: string;
  path: string;
}): Promise<void> {
  try {
    await db.report.create({
      data: {
        reporterId: null,
        targetType: input.type,
        targetId: input.id,
        ownerId: input.ownerId,
        reason: ReportReason.FILTER,
        snapshot: input.snapshot.slice(0, 4000),
        path: input.path.slice(0, 300),
        priority: 15,
      },
    });
  } catch (error) {
    // İçerik zaten kaydedildi; işaret düşmezse kişinin işi bozulmasın.
    log.error("filter.flag_failed", { error });
  }
}

// ---------------------------------------------------------------- yönetim

export function listTerms() {
  return db.blockedTerm.findMany({
    orderBy: { term: "asc" },
    select: { id: true, term: true, action: true },
  });
}

export async function addTerm(
  adminId: string,
  raw: string,
  action: FilterAction,
): Promise<ActionResult> {
  const term = normalizeTerm(raw);
  if (term.length < 2) return failure(400, "INVALID_INPUT");
  await db.blockedTerm.upsert({
    where: { term },
    create: { term, action, createdById: adminId },
    update: { action },
  });
  await recordAudit(adminId, "FILTER_TERM_ADDED", "TERM", term, { action });
  await bumpVersion();
  return success;
}

export async function removeTerm(
  adminId: string,
  id: string,
): Promise<ActionResult> {
  const term = await db.blockedTerm.findUnique({ where: { id } });
  if (!term) return failure(404, "NOT_FOUND");
  await db.blockedTerm.delete({ where: { id } });
  await recordAudit(adminId, "FILTER_TERM_REMOVED", "TERM", term.term);
  await bumpVersion();
  return success;
}

/** Testler için: listeyi bellekten atar. */
export function forgetTerms(): void {
  cache = null;
}
