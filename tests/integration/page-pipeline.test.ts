import { connect } from "node:net";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";
import { putObject } from "@/lib/storage";
import { processUploadedPages } from "@/server/page-processing";
import { resetDatabase } from "./reset";

/**
 * Gerçek ClamAV ve depoyla hat denemesi (Faz 5 kabul ölçütleri). Taklitli
 * sürümü page-processing.test.ts'tedir. Tarayıcı açık değilse atlanır:
 * `pnpm services:scan`.
 */
async function isScannerUp(): Promise<boolean> {
  const { hostname, port } = new URL(env.CLAMAV_URL ?? "tcp://localhost:3310");
  return new Promise((resolve) => {
    const socket = connect(Number(port), hostname);
    socket.setTimeout(2000);
    socket.once("connect", () => socket.write("zPING\0"));
    socket.once("data", (reply) => {
      socket.destroy();
      resolve(reply.toString().startsWith("PONG"));
    });
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const scannerUp = await isScannerUp();

async function createBucket() {
  const storage = new S3Client({
    endpoint: env.STORAGE_ENDPOINT,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
  });
  await storage
    .send(new CreateBucketCommand({ Bucket: env.STORAGE_BUCKET }))
    .catch((error: Error) => {
      if (!error.name.startsWith("BucketAlready")) throw error;
    });
}

async function createChapter() {
  const user = await db.user.create({
    data: { name: "Çizer", email: "cizer@example.com", username: "cizer" },
  });
  const work = await db.work.create({
    data: {
      authorId: user.id,
      title: "Uzun Şerit",
      slug: "uzun-serit",
      type: "WEBTOON",
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: new Date(),
    },
  });
  const chapter = await db.chapter.create({
    data: { workId: work.id, number: 1, title: "Bir" },
  });
  return { userId: user.id, chapterId: chapter.id };
}

async function upload(
  owner: { userId: string; chapterId: string },
  position: number,
  data: Buffer,
) {
  const sourceKey = `yuklemeler/${owner.userId}/${crypto.randomUUID()}`;
  await putObject(sourceKey, data, "image/png");
  return db.chapterPage.create({
    data: {
      chapterId: owner.chapterId,
      position,
      sourceKey,
      contentType: "image/png",
      bytes: data.length,
      status: "UPLOADED",
    },
  });
}

/** Çizim yoğunluğunda bir şerit: düz renk ölçümü yanıltır. */
async function stripPng(seed: number) {
  const small = { width: 100, height: 300, channels: 3 as const };
  const noise = Buffer.alloc(small.width * small.height * 3);
  for (let i = 0; i < noise.length; i++) {
    noise[i] = (Math.sin(i * 12.9898 + seed) * 43758.5453) & 0xff;
  }
  return sharp(noise, { raw: small })
    .resize(800, 2400, { kernel: "cubic" })
    .png()
    .toBuffer();
}

/** EICAR deneme dizisi; depoda dosya olarak durmasın diye parçadan kurulur. */
const eicar = () =>
  Buffer.from(
    [
      "X5O!P%@AP[4\\PZX54(P^)7CC)7}$",
      "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
    ].join(""),
  );

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe.runIf(scannerUp)("gerçek tarayıcı ve depoyla sayfa hattı", () => {
  it("virüslü ve bozuk dosyayı reddeder, 60 sayfayı dakikalar içinde hazırlar", async () => {
    await resetDatabase();
    await redis.flushdb();
    await createBucket();
    const owner = await createChapter();

    const infected = await upload(owner, 0, eicar());
    const broken = await upload(
      owner,
      1,
      Buffer.concat([(await stripPng(0)).subarray(0, 4000)]),
    );
    const strips = await Promise.all([1, 2, 3, 4].map(stripPng));
    for (let index = 0; index < 60; index++) {
      await upload(owner, index + 2, strips[index % strips.length]!);
    }

    const started = performance.now();
    let batches = 0;
    while ((await processUploadedPages(new Date())) > 0) batches++;
    const seconds = (performance.now() - started) / 1000;

    const pages = await db.chapterPage.findMany({
      where: { chapterId: owner.chapterId },
      orderBy: { position: "asc" },
      select: { id: true, status: true, error: true, segments: true },
    });
    console.info(
      "hat ölçümü:",
      JSON.stringify({
        pages: 60,
        seconds: Math.round(seconds),
        perPage: Number((seconds / 62).toFixed(2)),
        batches,
      }),
    );
    expect(pages.find(({ id }) => id === infected.id)).toMatchObject({
      status: "FAILED",
      error: "INFECTED",
      segments: null,
    });
    expect(pages.find(({ id }) => id === broken.id)).toMatchObject({
      status: "FAILED",
      error: "INVALID_IMAGE",
    });
    const ready = pages.filter(({ status }) => status === "READY");
    expect(ready).toHaveLength(60);
    // Hat süresinin kendisi; worker'ın bekleme aralıkları ayrıca eklenir.
    expect(seconds).toBeLessThan(180);
  }, 600_000);
});
