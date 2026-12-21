import { randomBytes, randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";
import sharp from "sharp";
import { createBucket, createUser, db, putFile } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

const PAGES = 60;
const HEIGHT = 1600;
const WIDTHS = [720, 1080];

/**
 * Gerçek sayfaya yakın ağırlıkta görsel: düz renk birkaç bayta sıkışır, ölçümü
 * yanıltır. Kaba gürültü büyütülünce çizim kadar yer tutar.
 */
async function encode(width: number, seed: number) {
  const small = { width: 90, height: 200, channels: 3 as const };
  const noise = Buffer.alloc(small.width * small.height * 3);
  for (let i = 0; i < noise.length; i++) {
    noise[i] = (Math.sin(i * 12.9898 + seed) * 43758.5453) & 0xff;
  }
  const height = Math.round((HEIGHT * width) / 720);
  const image = sharp(noise, { raw: small }).resize(width, height, {
    kernel: "cubic",
  });
  return {
    height,
    webp: await image.clone().webp({ quality: 80 }).toBuffer(),
    avif: await image.clone().avif({ quality: 55 }).toBuffer(),
  };
}

async function createLongChapter() {
  const author = await createUser({});
  const now = new Date();
  const slug = `uzun-serit-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Uzun Şerit",
      slug,
      type: "WEBTOON",
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Altmış sayfa",
          status: "PUBLISHED",
          publishedAt: now,
        },
      },
    },
    include: { chapters: true },
  });
  const chapter = work.chapters[0]!;
  // Dört farklı görsel dönüşümlü kullanılır: kodlama uzun sürmesin.
  const images = await Promise.all(
    [0, 1, 2, 3].map(async (seed) =>
      Promise.all(WIDTHS.map((width) => encode(width, seed))),
    ),
  );
  let bytes = 0;
  for (let position = 0; position < PAGES; position++) {
    const page = await db.chapterPage.create({
      data: {
        chapterId: chapter.id,
        position,
        sourceKey: `yuklemeler/${chapter.id}/${position}`,
        contentType: "image/png",
        bytes: 1000,
      },
    });
    const variants = [];
    for (const [index, width] of WIDTHS.entries()) {
      const image = images[position % images.length]![index]!;
      const name = `sayfalar/${page.id}/0-${width}-${randomBytes(8).toString("hex")}`;
      await putFile(`${name}.webp`, image.webp, "image/webp");
      await putFile(`${name}.avif`, image.avif, "image/avif");
      if (width === 720) bytes += image.avif.length;
      variants.push({
        width,
        height: image.height,
        webp: `${name}.webp`,
        avif: `${name}.avif`,
      });
    }
    await db.chapterPage.update({
      where: { id: page.id },
      data: {
        status: "READY",
        width: 720,
        height: HEIGHT,
        segments: [
          {
            width: 720,
            height: HEIGHT,
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
            variants,
          },
        ],
      },
    });
  }
  return { path: `/oku/${slug}/${chapter.id}`, bytes };
}

declare global {
  interface Window {
    vitals: { lcp: number; cls: number };
  }
}

test("60 sayfalık görsel bölüm yavaş mobil ağda hedefleri tutar", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const chapter = await createLongChapter();
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.vitals = { lcp: 0, cls: 0 };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        window.vitals.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) window.vitals.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

  // Isınma: sunucu sayfayı ilk kez derlemesin, ölçüm okurun gördüğü olsun.
  await page.goto(chapter.path);
  await page.goto("about:blank");

  // Lighthouse'un mobil ayarı: yavaş 4G ve dört kat yavaş işlemci.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  let requested = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/pages/")) requested++;
  });
  await page.goto(chapter.path);
  const pictures = page.getByRole("main").locator("picture img");
  await expect(pictures).toHaveCount(PAGES);
  await expect
    .poll(() =>
      pictures
        .first()
        .evaluate(
          (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
        ),
    )
    .toBe(true);
  // İlk ekranda bütün bölüm indirilmez.
  const firstScreen = requested;
  expect(firstScreen).toBeLessThanOrEqual(6);

  // Okur gibi aşağı iner: görseller yer tutucuya oturur, sayfa kaymaz.
  for (let step = 0; step < 12; step++) {
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(250);
  }
  const vitals = await page.evaluate(() => window.vitals);
  console.info(
    "60 sayfa:",
    JSON.stringify({
      lcpMs: Math.round(vitals.lcp),
      cls: Number(vitals.cls.toFixed(3)),
      firstScreenRequests: firstScreen,
      afterScrollRequests: requested,
      chapterKb: Math.round(chapter.bytes / 1024),
    }),
  );
  expect(vitals.lcp).toBeGreaterThan(0);
  expect(vitals.lcp).toBeLessThan(2500);
  expect(vitals.cls).toBeLessThan(0.1);

  // Okurun aldığı adres çalışır; imzası ya da süresi oynanınca çalışmaz.
  const signed = new URL(
    await pictures
      .first()
      .evaluate((image: HTMLImageElement) => image.currentSrc),
  );
  expect((await page.request.get(signed.href)).status()).toBe(200);
  const unsigned = `${signed.origin}${signed.pathname}`;
  expect((await page.request.get(unsigned)).status()).toBe(403);
  const later = new URL(signed);
  later.searchParams.set(
    "e",
    String(Number(signed.searchParams.get("e")) + 1800),
  );
  expect((await page.request.get(later.href)).status()).toBe(403);
  const expired = new URL(signed);
  expired.searchParams.set("e", String(Math.floor(Date.now() / 1000) - 60));
  expect((await page.request.get(expired.href)).status()).toBe(403);
  await context.close();
});
