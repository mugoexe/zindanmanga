import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { pageSegmentsSchema } from "@/lib/page-segments";
import { redis } from "@/lib/redis";
import { purgeClosedAccounts } from "@/server/account";
import {
  processUploadedPages,
  purgeStorageGarbage,
} from "@/server/page-processing";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

// Gerçek ClamAV ve depo elle denendi (EICAR, SeaweedFS); burada taklit.
const fakes = vi.hoisted(() => ({
  objects: new Map<string, { data: Uint8Array; cacheControl?: string }>(),
  failingKeys: new Set<string>(),
  failPutAfter: Number.POSITIVE_INFINITY,
  puts: 0,
  scan: "clean" as "clean" | "infected" | "down",
}));
vi.mock("@/lib/storage", () => ({
  getObject: async (key: string) => fakes.objects.get(key)?.data ?? null,
  putObject: async (
    key: string,
    data: Buffer,
    _type: string,
    cacheControl?: string,
  ) => {
    if (++fakes.puts > fakes.failPutAfter) throw new Error("depo kapalı");
    fakes.objects.set(key, { data: new Uint8Array(data), cacheControl });
  },
  deleteObject: async (key: string) => {
    if (fakes.failingKeys.has(key)) throw new Error("depo kapalı");
    fakes.objects.delete(key);
  },
}));
vi.mock("@/lib/virus-scan", () => ({
  scanBuffer: async () => {
    if (fakes.scan === "down") throw new Error("ECONNREFUSED");
    return fakes.scan === "infected"
      ? { infected: true, signature: "Eicar-Test-Signature" }
      : { infected: false };
  },
}));

const createUser = (username: string) =>
  db.user.create({
    data: { name: "A", email: `${username}@example.com`, username },
  });

async function uploadedPage(input: Buffer, userName = "cizer") {
  const user =
    (await db.user.findUnique({ where: { username: userName } })) ??
    (await createUser(userName));
  const { workId } = await createWork(user, {
    title: `Şerit ${Math.random()}`,
    genre: "fantastik",
    synopsis: "Özet",
    tags: [],
    ageRating: "GENERAL",
    stage: "ONGOING",
    warnings: [],
  });
  if (!workId) throw new Error("Eser oluşmadı.");
  await db.work.update({ where: { id: workId }, data: { type: "WEBTOON" } });
  const chapter = await db.chapter.create({
    data: { workId, number: 1, title: "Bir" },
  });
  const sourceKey = `yuklemeler/${user.id}/${crypto.randomUUID()}`;
  fakes.objects.set(sourceKey, { data: new Uint8Array(input) });
  const page = await db.chapterPage.create({
    data: {
      chapterId: chapter.id,
      position: 1,
      sourceKey,
      contentType: "image/png",
      bytes: input.length,
      status: "UPLOADED",
    },
  });
  return { user, page };
}

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#204060" } })
    .png()
    .toBuffer();

const garbageKeys = async () =>
  (await db.storageGarbage.findMany({ select: { key: true } }))
    .map(({ key }) => key)
    .sort();

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  fakes.objects.clear();
  fakes.failingKeys.clear();
  fakes.failPutAfter = Number.POSITIVE_INFINITY;
  fakes.puts = 0;
  fakes.scan = "clean";
});

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe("sayfa işleme", () => {
  it("şeridi parçalar, varyantları saklar, özgün dosyayı silinecekler listesine koyar", async () => {
    const { page } = await uploadedPage(await png(800, 3000));
    expect(await processUploadedPages(new Date())).toBe(1);

    const ready = await db.chapterPage.findUniqueOrThrow({
      where: { id: page.id },
    });
    expect(ready).toMatchObject({
      status: "READY",
      width: 800,
      height: 3000,
      error: null,
    });
    const segments = pageSegmentsSchema.parse(ready.segments);
    expect(segments.map(({ height }) => height)).toEqual([1500, 1500]);
    expect(ready.blurhash).toBe(segments[0]?.blurhash);
    for (const segment of segments) {
      expect(segment.variants.map(({ width }) => width)).toEqual([720, 800]);
      for (const variant of segment.variants) {
        for (const key of [variant.webp, variant.avif]) {
          expect(key).toMatch(
            new RegExp(
              `^sayfalar/${page.id}/\\d-\\d+-[0-9a-f]{16}\\.(webp|avif)$`,
            ),
          );
          expect(fakes.objects.get(key)?.cacheControl).toContain("immutable");
        }
      }
    }
    expect(await garbageKeys()).toEqual([page.sourceKey]);
  });

  it("virüslü ve bozuk dosyayı düşürür", async () => {
    fakes.scan = "infected";
    const infected = await uploadedPage(await png(400, 400));
    await processUploadedPages(new Date());
    fakes.scan = "clean";
    const broken = await uploadedPage(Buffer.from("<svg onload=alert(1)>"));
    await processUploadedPages(new Date());

    for (const [{ page }, error] of [
      [infected, "INFECTED"],
      [broken, "INVALID_IMAGE"],
    ] as const) {
      expect(
        await db.chapterPage.findUniqueOrThrow({ where: { id: page.id } }),
      ).toMatchObject({ status: "FAILED", error, segments: null });
    }
    expect(await garbageKeys()).toEqual(
      [infected.page.sourceKey, broken.page.sourceKey].sort(),
    );
  });

  it("tarayıcı kapalıyken sayfayı bekletir, deneme hakkından düşmez", async () => {
    fakes.scan = "down";
    const { page } = await uploadedPage(await png(400, 400));
    expect(await processUploadedPages(new Date())).toBe(0);
    expect(
      await db.chapterPage.findUniqueOrThrow({ where: { id: page.id } }),
    ).toMatchObject({ status: "UPLOADED", attempts: 0 });

    fakes.scan = "clean";
    await processUploadedPages(new Date());
    expect(
      (await db.chapterPage.findUniqueOrThrow({ where: { id: page.id } }))
        .status,
    ).toBe("READY");
  });

  it("yarıda kalan yüklemenin dosyalarını siler, üç denemede düşürür", async () => {
    const { page } = await uploadedPage(await png(400, 400));
    for (let attempt = 1; attempt <= 3; attempt++) {
      fakes.puts = 0;
      fakes.failPutAfter = 1;
      await processUploadedPages(new Date());
      const row = await db.chapterPage.findUniqueOrThrow({
        where: { id: page.id },
      });
      expect(row.attempts).toBe(attempt);
      expect(row.status).toBe(attempt < 3 ? "UPLOADED" : "FAILED");
    }
    // Her denemede yüklenebilen tek dosya silinecekler listesine girdi.
    const keys = await garbageKeys();
    expect(keys.filter((key) => key.startsWith("sayfalar/"))).toHaveLength(3);
  });

  it("çöken worker'ın bıraktığı sayfayı sıraya geri koyar", async () => {
    const { page } = await uploadedPage(await png(400, 400));
    const now = new Date();
    await db.chapterPage.update({
      where: { id: page.id },
      data: { status: "PROCESSING" },
    });
    // Henüz eskimedi: dokunulmaz.
    expect(await processUploadedPages(now)).toBe(0);
    const later = new Date(now.getTime() + 11 * 60 * 1000);
    expect(await processUploadedPages(later)).toBe(1);
    expect(
      await db.chapterPage.findUniqueOrThrow({ where: { id: page.id } }),
    ).toMatchObject({ status: "READY", attempts: 1 });
  });

  it("iki worker aynı sayfayı işlemez", async () => {
    await uploadedPage(await png(400, 400));
    const counts = await Promise.all([
      processUploadedPages(new Date()),
      processUploadedPages(new Date()),
    ]);
    expect(counts.reduce((total, count) => total + count, 0)).toBe(1);
  });
});

describe("dosya temizliği", () => {
  it("hesap kalıcı silinince işlenmiş sayfa dosyaları da depodan gider", async () => {
    const { user, page } = await uploadedPage(await png(800, 2000));
    await processUploadedPages(new Date());
    await purgeStorageGarbage();
    const files = [...fakes.objects.keys()];
    expect(files.length).toBeGreaterThan(0);
    expect(files.every((key) => key.startsWith(`sayfalar/${page.id}/`))).toBe(
      true,
    );

    const longAgo = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    await db.user.update({
      where: { id: user.id },
      data: { deletedAt: longAgo },
    });
    expect(await purgeClosedAccounts(new Date())).toBe(1);
    expect(await db.chapterPage.count()).toBe(0);

    expect(await purgeStorageGarbage()).toBeGreaterThanOrEqual(files.length);
    expect(fakes.objects.size).toBe(0);
    expect(await db.storageGarbage.count()).toBe(0);
  });

  it("silinemeyen dosyayı listede tutar", async () => {
    await db.storageGarbage.createMany({
      data: [{ key: "a" }, { key: "b" }],
    });
    fakes.objects.set("a", { data: new Uint8Array(1) });
    fakes.objects.set("b", { data: new Uint8Array(1) });
    fakes.failingKeys.add("b");

    expect(await purgeStorageGarbage()).toBe(1);
    expect(await garbageKeys()).toEqual(["b"]);
    expect([...fakes.objects.keys()]).toEqual(["b"]);
  });
});
