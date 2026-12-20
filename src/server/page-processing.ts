import { PageStatus, type Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { processPageImage } from "@/lib/page-images";
import type { PageSegments } from "@/lib/page-segments";
import { deleteObject, getObject, putObject } from "@/lib/storage";
import { scanBuffer, type ScanResult } from "@/lib/virus-scan";

const BATCH = 3;
// Bu kadar süredir işleniyor görünen sayfanın worker'ı çökmüş sayılır.
const STALE_AFTER = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const GARBAGE_BATCH = 200;
// Dosya adı içerikten türer, değişmez: CDN ve tarayıcı süresiz saklayabilir.
const IMMUTABLE = "public, max-age=31536000, immutable";

type ClaimedPage = {
  id: string;
  sourceKey: string;
  attempts: number;
  chapterId: string;
};

async function scan(data: Uint8Array): Promise<ScanResult> {
  // Canlıda adres zorunlu (env.ts). Geliştirmede tarayıcı açılmadıysa atlanır.
  if (!env.CLAMAV_URL) {
    log.warn("page.scan_skipped");
    return { infected: false };
  }
  return scanBuffer(data, env.CLAMAV_URL);
}

/**
 * Sırası gelen sayfayı bu worker'a ayırır. İki worker aynı sayfayı alamaz.
 * Bu turda denenmiş sayfa yeniden alınmaz: geçici hata bir sonraki tura kalır.
 */
async function claim(tried: string[]): Promise<ClaimedPage | null> {
  for (let tries = 0; tries < 5; tries++) {
    const next = await db.chapterPage.findFirst({
      where: { status: PageStatus.UPLOADED, id: { notIn: tried } },
      orderBy: { createdAt: "asc" },
      select: { id: true, sourceKey: true, attempts: true, chapterId: true },
    });
    if (!next) return null;
    const { count } = await db.chapterPage.updateMany({
      where: { id: next.id, status: PageStatus.UPLOADED },
      data: { status: PageStatus.PROCESSING },
    });
    if (count === 1) return next;
  }
  return null;
}

async function trash(tx: Prisma.TransactionClient, keys: string[]) {
  if (keys.length === 0) return;
  await tx.storageGarbage.createMany({ data: keys.map((key) => ({ key })) });
}

/** Özgün dosya silinecekler listesine girer, sayfa hata kodunu taşır. */
async function fail(page: ClaimedPage, error: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.chapterPage.updateMany({
      where: { id: page.id, status: PageStatus.PROCESSING },
      data: { status: PageStatus.FAILED, error },
    });
    await trash(tx, [page.sourceKey]);
  });
  log.warn("page.failed", { pageId: page.id, error });
}

/** Geçici sorunda sayfayı yeniden sıraya koyar; deneme hakkı biterse düşürür. */
async function retry(page: ClaimedPage, uploaded: string[]): Promise<void> {
  await db.$transaction(async (tx) => {
    await trash(tx, uploaded);
    const attempts = page.attempts + 1;
    await tx.chapterPage.updateMany({
      where: { id: page.id, status: PageStatus.PROCESSING },
      data:
        attempts >= MAX_ATTEMPTS
          ? { status: PageStatus.FAILED, error: "PROCESSING_FAILED", attempts }
          : { status: PageStatus.UPLOADED, attempts },
    });
  });
}

async function processOne(page: ClaimedPage): Promise<"done" | "scanner_down"> {
  const source = await getObject(page.sourceKey);
  if (!source) {
    await fail(page, "SOURCE_MISSING");
    return "done";
  }

  let verdict: ScanResult;
  try {
    verdict = await scan(source);
  } catch (error) {
    // Taranamayan dosya yayına girmez; deneme hakkından da düşmez.
    log.error("page.scan_unavailable", { pageId: page.id, error });
    await db.chapterPage.updateMany({
      where: { id: page.id, status: PageStatus.PROCESSING },
      data: { status: PageStatus.UPLOADED },
    });
    return "scanner_down";
  }
  if (verdict.infected) {
    log.warn("page.infected", {
      pageId: page.id,
      signature: verdict.signature,
    });
    await fail(page, "INFECTED");
    return "done";
  }

  const result = await processPageImage(source);
  if ("error" in result) {
    await fail(page, result.error);
    return "done";
  }

  const uploaded: string[] = [];
  try {
    const segments: PageSegments = [];
    for (const [index, segment] of result.segments.entries()) {
      const variants = new Map<
        number,
        { width: number; height: number; webp: string; avif: string }
      >();
      for (const file of segment.files) {
        const key = `sayfalar/${page.id}/${index}-${file.width}-${file.hash}.${file.format}`;
        await putObject(key, file.data, `image/${file.format}`, IMMUTABLE);
        uploaded.push(key);
        const variant = variants.get(file.width) ?? {
          width: file.width,
          height: file.height,
          webp: "",
          avif: "",
        };
        variant[file.format] = key;
        variants.set(file.width, variant);
      }
      segments.push({
        width: segment.width,
        height: segment.height,
        blurhash: segment.blurhash,
        variants: [...variants.values()],
      });
    }

    const ready = await db.$transaction(async (tx) => {
      const { count } = await tx.chapterPage.updateMany({
        where: { id: page.id, status: PageStatus.PROCESSING },
        data: {
          status: PageStatus.READY,
          width: result.width,
          height: result.height,
          blurhash: segments[0]?.blurhash ?? null,
          segments,
          error: null,
        },
      });
      // Sayfa bu arada silindiyse üretilen dosyalar da gider.
      await trash(tx, count === 1 ? [page.sourceKey] : uploaded);
      return count === 1;
    });
    if (ready) log.info("page.ready", { pageId: page.id });
  } catch (error) {
    log.error("page.processing_failed", { pageId: page.id, error });
    await retry(page, uploaded);
  }
  return "done";
}

/** Worker çökünce PROCESSING'de kalan sayfaları sıraya geri koyar. */
async function recoverStale(now: Date): Promise<void> {
  const where = {
    status: PageStatus.PROCESSING,
    updatedAt: { lt: new Date(now.getTime() - STALE_AFTER) },
  };
  await db.chapterPage.updateMany({
    where: { ...where, attempts: { gte: MAX_ATTEMPTS - 1 } },
    data: {
      status: PageStatus.FAILED,
      error: "PROCESSING_FAILED",
      attempts: { increment: 1 },
    },
  });
  await db.chapterPage.updateMany({
    where,
    data: { status: PageStatus.UPLOADED, attempts: { increment: 1 } },
  });
}

/** Yüklenmiş sayfaları tarar ve işler. İşlenen sayfa sayısını döner. */
/**
 * `touched`: verilirse işlenen sayfaların bölümleri eklenir; worker bu
 * bölümlerin herkese açık sayfasını tazeler.
 */
export async function processUploadedPages(
  now: Date,
  touched?: Set<string>,
): Promise<number> {
  await recoverStale(now);
  let processed = 0;
  const tried: string[] = [];
  for (let index = 0; index < BATCH; index++) {
    const page = await claim(tried);
    if (!page) break;
    tried.push(page.id);
    if ((await processOne(page)) === "scanner_down") break;
    touched?.add(page.chapterId);
    processed++;
  }
  return processed;
}

/** Silinecekler listesindeki dosyaları depodan siler. */
export async function purgeStorageGarbage(): Promise<number> {
  const rows = await db.storageGarbage.findMany({
    orderBy: { createdAt: "asc" },
    take: GARBAGE_BATCH,
    select: { id: true, key: true },
  });
  const removed: string[] = [];
  for (const row of rows) {
    try {
      await deleteObject(row.key);
      removed.push(row.id);
    } catch (error) {
      // Satır kalır, sonraki turda yeniden denenir.
      log.error("storage.delete_failed", { key: row.key, error });
    }
  }
  const { count } = await db.storageGarbage.deleteMany({
    where: { id: { in: removed } },
  });
  return count;
}
