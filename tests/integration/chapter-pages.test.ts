import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import {
  AUTHOR_QUOTA_BYTES,
  CHAPTER_MAX_BYTES,
  CHAPTER_MAX_PAGES,
  PENDING_PAGE_TTL,
  UPLOAD_URL_TTL,
} from "@/lib/page-limits";
import { redis } from "@/lib/redis";
import {
  cleanPendingPages,
  completePageUploads,
  requestPageUploads,
} from "@/server/chapter-pages";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

// Gerçek depo davranışı (imza, boyut, tür, süre) elle denendi; burada taklit.
const storage = vi.hoisted(() => ({
  objects: new Map<string, { bytes: number; contentType: string }>(),
  failing: new Set<string>(),
}));
vi.mock("@/lib/storage", () => ({
  presignPut: async (key: string, _type: string, _bytes: number, ttl: number) =>
    `https://depo.test/${key}?ttl=${ttl}`,
  headObject: async (key: string) => storage.objects.get(key) ?? null,
  deleteObject: async (key: string) => {
    if (storage.failing.has(key)) throw new Error("depo kapalı");
    storage.objects.delete(key);
  },
  putObject: async () => undefined,
}));

const MB = 1024 * 1024;
const png = (size: number) => ({ type: "image/png" as const, size });

const createUser = (username: string) =>
  db.user.create({
    data: { name: "A", email: `${username}@example.com`, username },
  });

async function visualChapter(
  user: { id: string; username: string | null },
  type: WorkType = "WEBTOON",
  title = "Gece Şeridi",
) {
  const { workId } = await createWork(user, {
    title,
    genre: "fantastik",
    synopsis: "Özet",
    tags: [],
    ageRating: "GENERAL",
    stage: "ONGOING",
    warnings: [],
  });
  if (!workId) throw new Error("Eser oluşmadı.");
  await db.work.update({ where: { id: workId }, data: { type } });
  const chapter = await db.chapter.create({
    data: { workId, number: 1, title: "Bir" },
  });
  return chapter.id;
}

/** Sınır denemeleri için yüklenmiş sayfa satırları. */
async function fill(chapterId: string, count: number, bytes: number) {
  await db.chapterPage.createMany({
    data: Array.from({ length: count }, (_, index) => ({
      chapterId,
      position: index + 1,
      sourceKey: `dolgu/${chapterId}/${index}`,
      contentType: "image/png",
      bytes,
      status: "UPLOADED" as const,
    })),
  });
}

async function upload(userId: string, chapterId: string, files = [png(1000)]) {
  const result = await requestPageUploads(userId, { chapterId, files });
  if (!result.uploads)
    throw new Error(`Adres alınamadı: ${result.error?.code}`);
  const pages = await db.chapterPage.findMany({
    where: { id: { in: result.uploads.map(({ id }) => id) } },
    orderBy: { position: "asc" },
  });
  return { uploads: result.uploads, pages };
}

const put = (page: { sourceKey: string; bytes: number; contentType: string }) =>
  storage.objects.set(page.sourceKey, {
    bytes: page.bytes,
    contentType: page.contentType,
  });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  storage.objects.clear();
  storage.failing.clear();
});

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe("yükleme adresi", () => {
  it("sırayla sayfa açar, anahtarı sunucu üretir", async () => {
    const user = await createUser("cizer");
    const chapterId = await visualChapter(user);
    const first = await upload(user.id, chapterId, [png(1000), png(2000)]);
    const second = await upload(user.id, chapterId, [png(3000)]);

    expect(first.uploads.map(({ position }) => position)).toEqual([1, 2]);
    expect(second.uploads[0]?.position).toBe(3);
    for (const page of [...first.pages, ...second.pages]) {
      expect(page.status).toBe("PENDING");
      expect(page.sourceKey).toMatch(
        new RegExp(`^yuklemeler/${user.id}/[0-9a-f-]{36}$`),
      );
    }
    expect(first.pages.map(({ bytes }) => bytes)).toEqual([1000, 2000]);
    expect(first.uploads[0]?.url).toContain(`ttl=${UPLOAD_URL_TTL}`);
  });

  it("başkasının, roman türünün ya da silinmiş bölümün adresini vermez", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    const novel = await visualChapter(owner, "NOVEL", "Roman");
    const deleted = await visualChapter(owner, "MANGA", "Silinen");
    await db.chapter.update({
      where: { id: deleted },
      data: { deletedAt: new Date() },
    });

    for (const [userId, id] of [
      [other.id, chapterId],
      [owner.id, novel],
      [owner.id, deleted],
    ] as const) {
      const result = await requestPageUploads(userId, {
        chapterId: id,
        files: [png(10)],
      });
      expect(result.error).toEqual({ status: 404, code: "NOT_FOUND" });
    }
    expect(await db.chapterPage.count()).toBe(0);
  });

  it("bölümün sayfa ve boyut sınırını uygular", async () => {
    const user = await createUser("cizer");
    const full = await visualChapter(user);
    await fill(full, CHAPTER_MAX_PAGES - 1, 10);
    const pages = await requestPageUploads(user.id, {
      chapterId: full,
      files: [png(10), png(10)],
    });
    expect(pages.error?.code).toBe("TOO_MANY_PAGES");
    expect(
      (await requestPageUploads(user.id, { chapterId: full, files: [png(10)] }))
        .error,
    ).toBeNull();

    const heavy = await visualChapter(user, "MANHUA", "Ağır");
    await fill(heavy, 1, CHAPTER_MAX_BYTES - 5 * MB);
    const bytes = await requestPageUploads(user.id, {
      chapterId: heavy,
      files: [png(3 * MB), png(3 * MB)],
    });
    expect(bytes.error?.code).toBe("CHAPTER_TOO_LARGE");
  });

  it("yazar kotası tüm eserleri ve bekleyen yüklemeleri sayar", async () => {
    const user = await createUser("cizer");
    const old = await visualChapter(user, "WEBTOON", "Eski");
    const chapterId = await visualChapter(user, "MANGA", "Yeni");
    // Toplam 2 GB'ı (Int sınırı) aşar: kota denetimi büyük toplamı da doğru okumalı.
    await fill(old, 5, (AUTHOR_QUOTA_BYTES - 15 * MB) / 5);
    await upload(user.id, chapterId, [png(10 * MB)]);

    const result = await requestPageUploads(user.id, {
      chapterId,
      files: [png(10 * MB)],
    });
    expect(result.error?.code).toBe("QUOTA_EXCEEDED");
  });

  it("aynı anda gelen istekler kotayı birlikte aşamaz", async () => {
    const user = await createUser("cizer");
    const stored = await visualChapter(user, "MANGA", "Arşiv");
    await fill(stored, 5, (AUTHOR_QUOTA_BYTES - 30 * MB) / 5);
    const chapters: string[] = [];
    for (const title of ["Bir", "İki", "Üç", "Dört", "Beş", "Altı"]) {
      chapters.push(await visualChapter(user, "WEBTOON", title));
    }

    // Bağlantılar önceden açılır, yoksa işlemler bağlantı beklerken kendiliğinden
    // sıraya girer ve yarış hiç oluşmaz.
    await Promise.all(chapters.map(() => db.user.count()));
    // Kalan 30 MB'a 20 MB'lık isteklerden yalnızca biri sığar.
    const results = await Promise.all(
      chapters.map((chapterId) =>
        requestPageUploads(user.id, { chapterId, files: [png(20 * MB)] }),
      ),
    );
    const codes = results.map(({ error }) => error?.code ?? "OK");
    expect(codes.filter((code) => code === "OK")).toHaveLength(1);
    expect(codes.filter((code) => code === "QUOTA_EXCEEDED")).toHaveLength(5);
  });

  it("saatlik istek sınırı var", async () => {
    const user = await createUser("cizer");
    const chapterId = await visualChapter(user);
    for (let index = 0; index < 60; index++) {
      const { error } = await requestPageUploads(user.id, {
        chapterId,
        files: [png(10)],
      });
      expect(error).toBeNull();
    }
    const blocked = await requestPageUploads(user.id, {
      chapterId,
      files: [png(10)],
    });
    expect(blocked.error?.status).toBe(429);
  });
});

describe("yüklemeyi tamamlama", () => {
  it("depodaki dosya beyanla tutarsa işlenmeye hazır olur", async () => {
    const user = await createUser("cizer");
    const chapterId = await visualChapter(user);
    const { pages } = await upload(user.id, chapterId, [png(1000), png(2000)]);
    const [sent, waiting] = pages;
    if (!sent || !waiting) throw new Error("Sayfa yok.");
    put(sent);

    const result = await completePageUploads(user.id, {
      chapterId,
      pageIds: [sent.id, waiting.id],
    });
    expect(result.pages).toEqual(
      expect.arrayContaining([
        { id: sent.id, status: "UPLOADED" },
        { id: waiting.id, status: "MISSING" },
      ]),
    );
    const statuses = await db.chapterPage.findMany({
      orderBy: { position: "asc" },
      select: { status: true },
    });
    expect(statuses.map(({ status }) => status)).toEqual([
      "UPLOADED",
      "PENDING",
    ]);

    // Tamamlanan sayfa yeniden işlenmez.
    const again = await completePageUploads(user.id, {
      chapterId,
      pageIds: [sent.id],
    });
    expect(again.error?.status).toBe(404);
  });

  it("boyutu ya da türü tutmayan dosyayı siler", async () => {
    const user = await createUser("cizer");
    const chapterId = await visualChapter(user);
    const { pages } = await upload(user.id, chapterId, [png(1000), png(1000)]);
    const [bigger, html] = pages;
    if (!bigger || !html) throw new Error("Sayfa yok.");
    storage.objects.set(bigger.sourceKey, {
      bytes: 9000,
      contentType: "image/png",
    });
    storage.objects.set(html.sourceKey, {
      bytes: 1000,
      contentType: "text/html",
    });

    const result = await completePageUploads(user.id, {
      chapterId,
      pageIds: [bigger.id, html.id],
    });
    expect(result.pages?.map(({ status }) => status)).toEqual([
      "REJECTED",
      "REJECTED",
    ]);
    expect(storage.objects.size).toBe(0);
    expect(await db.chapterPage.count()).toBe(0);
  });

  it("başkasının sayfasını tamamlatmaz", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    const { pages } = await upload(owner.id, chapterId);
    const page = pages[0];
    if (!page) throw new Error("Sayfa yok.");
    put(page);

    const result = await completePageUploads(other.id, {
      chapterId,
      pageIds: [page.id],
    });
    expect(result.error?.status).toBe(404);
    expect(
      (await db.chapterPage.findUniqueOrThrow({ where: { id: page.id } }))
        .status,
    ).toBe("PENDING");
  });
});

describe("yarım yükleme temizliği", () => {
  it("süresi geçen bekleyenleri siler, diğerlerine dokunmaz", async () => {
    const user = await createUser("cizer");
    const chapterId = await visualChapter(user);
    const { pages } = await upload(user.id, chapterId, [
      png(10),
      png(10),
      png(10),
      png(10),
    ]);
    const [stale, broken, fresh, done] = pages;
    if (!stale || !broken || !fresh || !done) throw new Error("Sayfa yok.");
    const old = new Date(Date.now() - (PENDING_PAGE_TTL + 60) * 1000);
    await db.chapterPage.updateMany({
      where: { id: { in: [stale.id, broken.id, done.id] } },
      data: { createdAt: old },
    });
    await db.chapterPage.update({
      where: { id: done.id },
      data: { status: "UPLOADED" },
    });
    for (const page of pages) put(page);
    storage.failing.add(broken.sourceKey);

    expect(await cleanPendingPages(new Date())).toBe(1);
    const left = await db.chapterPage.findMany({ select: { id: true } });
    expect(left.map(({ id }) => id).sort()).toEqual(
      [broken.id, fresh.id, done.id].sort(),
    );
    expect(storage.objects.has(stale.sourceKey)).toBe(false);
    expect(storage.objects.has(done.sourceKey)).toBe(true);
  });
});
