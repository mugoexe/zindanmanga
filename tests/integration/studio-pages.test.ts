import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { PageSegments } from "@/lib/page-segments";
import { redis } from "@/lib/redis";
import { deletePage, listOwnPages, reorderPages } from "@/server/chapter-pages";
import {
  getPendingChapter,
  publishDueChapters,
  saveChapterDetails,
  setChapterLock,
  setChapterStatus,
} from "@/server/chapters";
import { processUploadedPages } from "@/server/page-processing";
import { NextRequest } from "next/server";
import { GET as servePage } from "@/app/api/pages/[page]/[file]/route";
import { signPages } from "@/server/page-urls";
import { getPublicChapter } from "@/server/public-works";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

vi.mock("@/lib/storage", () => ({
  presignGet: async (key: string) => `https://depo.test/${key}?imza`,
  presignPut: async (key: string) => `https://depo.test/${key}`,
  headObject: async () => null,
  deleteObject: async () => undefined,
  putObject: async () => undefined,
  // İşlenecek özgün dosya yok: sayfa hata koduyla kapanır, bölüm yine döner.
  getObject: async (key: string) =>
    key.startsWith("sayfalar/") ? new Uint8Array([1, 2, 3]) : null,
}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const segments: PageSegments = [
  {
    width: 720,
    height: 1000,
    blurhash: "LEHV6nWB2yk8",
    variants: [
      {
        width: 720,
        height: 1000,
        webp: "sayfalar/a.webp",
        avif: "sayfalar/a.avif",
      },
    ],
  },
];

const createUser = (username: string) =>
  db.user.create({
    data: { name: "A", email: `${username}@example.com`, username },
  });

async function visualChapter(user: { id: string; username: string | null }) {
  const { workId } = await createWork(user, {
    title: `Şerit ${user.username}`,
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
  return chapter.id;
}

type Status = "PENDING" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED";

async function addPages(chapterId: string, statuses: Status[]) {
  const pages = [];
  for (const [index, status] of statuses.entries()) {
    pages.push(
      await db.chapterPage.create({
        data: {
          chapterId,
          position: index + 1,
          sourceKey: `yuklemeler/${chapterId}/${index}`,
          contentType: "image/png",
          bytes: 1000,
          status,
          ...(status === "READY" && { width: 720, height: 1000, segments }),
        },
      }),
    );
  }
  return pages;
}

const order = async (chapterId: string) =>
  (
    await db.chapterPage.findMany({
      where: { chapterId },
      orderBy: { position: "asc" },
      select: { id: true },
    })
  ).map(({ id }) => id);

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
});

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe("stüdyo sayfa listesi", () => {
  it("yüklenmiş sayfaları sırayla, hazır olanı imzalı adresle verir", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [ready, failed] = await addPages(chapterId, [
      "READY",
      "FAILED",
      "PENDING",
    ]);
    await db.chapterPage.update({
      where: { id: failed!.id },
      data: { error: "INFECTED" },
    });

    const pages = await listOwnPages(user.id, chapterId);
    expect(pages?.map(({ id }) => id)).toEqual([ready!.id, failed!.id]);
    expect(pages?.[0]?.segments?.[0]?.variants[0]).toMatchObject({
      webp: "https://depo.test/sayfalar/a.webp?imza",
      avif: "https://depo.test/sayfalar/a.avif?imza",
    });
    expect(pages?.[1]).toMatchObject({ error: "INFECTED", segments: null });
  });

  it("başkasının bölümünü göstermez", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    await addPages(chapterId, ["READY"]);
    expect(await listOwnPages(other.id, chapterId)).toBeNull();
  });
});

describe("sayfa sıralama ve silme", () => {
  it("verilen sıraya dizer, yüklemesi süreni sona koyar", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [a, b, pending, c] = await addPages(chapterId, [
      "READY",
      "UPLOADED",
      "PENDING",
      "FAILED",
    ]);
    const result = await reorderPages(user.id, {
      chapterId,
      pageIds: [c!.id, a!.id, b!.id],
    });
    expect(result.error).toBeNull();
    expect(await order(chapterId)).toEqual([c!.id, a!.id, b!.id, pending!.id]);
    const positions = await db.chapterPage.findMany({
      where: { chapterId },
      orderBy: { position: "asc" },
      select: { position: true },
    });
    expect(positions.map(({ position }) => position)).toEqual([1, 2, 3, 4]);
  });

  it("eksik, fazla ya da yinelenen listeyi reddeder", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [a, b] = await addPages(chapterId, ["READY", "READY"]);
    const stranger = crypto.randomUUID();
    for (const pageIds of [
      [a!.id],
      [a!.id, a!.id],
      [a!.id, b!.id, stranger],
      [a!.id, stranger],
    ]) {
      const result = await reorderPages(user.id, { chapterId, pageIds });
      expect(result.error?.code).toBe("PAGES_CHANGED");
    }
    expect(await order(chapterId)).toEqual([a!.id, b!.id]);
  });

  it("başkasının bölümünü sıralatmaz, sayfasını sildirmez", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    const [a, b] = await addPages(chapterId, ["READY", "READY"]);

    const reorder = await reorderPages(other.id, {
      chapterId,
      pageIds: [b!.id, a!.id],
    });
    expect(reorder.error?.code).toBe("NOT_FOUND");
    expect((await deletePage(other.id, a!.id)).error?.code).toBe("NOT_FOUND");
    expect(await order(chapterId)).toEqual([a!.id, b!.id]);
  });

  it("silinen sayfanın dosyaları silinecekler listesine girer", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [a, b] = await addPages(chapterId, ["READY", "READY"]);

    expect((await deletePage(user.id, a!.id)).error).toBeNull();
    expect(await order(chapterId)).toEqual([b!.id]);
    const garbage = await db.storageGarbage.findMany({ select: { key: true } });
    expect(garbage.map(({ key }) => key).sort()).toEqual(
      [a!.sourceKey, "sayfalar/a.avif", "sayfalar/a.webp"].sort(),
    );
    expect((await deletePage(user.id, a!.id)).error?.code).toBe("NOT_FOUND");
  });
});

describe("görsel bölümün yayını", () => {
  it("sayfasız ya da işlenmemiş sayfalı bölüm yayımlanmaz", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const publish = () =>
      setChapterStatus(user.id, chapterId, { status: "PUBLISHED" });

    expect((await publish()).error?.code).toBe("NO_PAGES");
    const [, processing] = await addPages(chapterId, ["READY", "PROCESSING"]);
    expect((await publish()).error?.code).toBe("PAGES_NOT_READY");

    await db.chapterPage.update({
      where: { id: processing!.id },
      data: { status: "READY", segments },
    });
    const result = await publish();
    expect(result.error).toBeNull();
    // Yeni yazarın ilk bölümü onaya gidebilir; ikisi de yayın yolunda.
    expect(["PUBLISHED", "PENDING_REVIEW"]).toContain(
      (await db.chapter.findUniqueOrThrow({ where: { id: chapterId } })).status,
    );
  });

  it("zamanı gelen bölüm sayfaları hazır olana dek bekler", async () => {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [page] = await addPages(chapterId, ["UPLOADED"]);
    await db.chapter.update({
      where: { id: chapterId },
      data: { status: "SCHEDULED", publishAt: new Date(Date.now() - 1000) },
    });

    expect(await publishDueChapters()).toEqual([]);
    const waiting = await db.chapter.findUniqueOrThrow({
      where: { id: chapterId },
    });
    expect(waiting.status).toBe("SCHEDULED");

    await db.chapterPage.update({
      where: { id: page!.id },
      data: { status: "READY", segments },
    });
    expect(await publishDueChapters()).toHaveLength(1);
    const published = await db.chapter.findUniqueOrThrow({
      where: { id: chapterId },
    });
    expect(published.status).toBe("PUBLISHED");
  });
});

describe("görsel bölüm ayrıntıları", () => {
  it("başlık ve notu yalnızca yazar değiştirir", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    const input = { id: chapterId, title: "Yeni ad", authorNote: "" };

    expect((await saveChapterDetails(other.id, input)).error?.code).toBe(
      "NOT_FOUND",
    );
    expect((await saveChapterDetails(owner.id, input)).error).toBeNull();
    const chapter = await db.chapter.findUniqueOrThrow({
      where: { id: chapterId },
    });
    expect(chapter).toMatchObject({ title: "Yeni ad", authorNote: null });
  });
});

describe("okur ve moderatör görünümü", () => {
  async function publicChapter(status: "PUBLISHED" | "PENDING_REVIEW") {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const chapter = await db.chapter.update({
      where: { id: chapterId },
      data: { status, publishedAt: new Date() },
      select: { work: { select: { id: true, slug: true } } },
    });
    await db.work.update({
      where: { id: chapter.work.id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        originalConfirmedAt: new Date(),
      },
    });
    return { chapterId, slug: chapter.work.slug };
  }

  it("okura yalnızca hazır sayfalar, sırayla ve uygulama adresiyle gider", async () => {
    const { chapterId, slug } = await publicChapter("PUBLISHED");
    const [first, , third] = await addPages(chapterId, [
      "READY",
      "PROCESSING",
      "READY",
    ]);
    await db.chapterPage.update({
      where: { id: third!.id },
      data: { position: 0 },
    });

    const chapter = await getPublicChapter(slug, chapterId);
    expect(chapter?.pages.map(({ id }) => id)).toEqual([third!.id, first!.id]);
    const variant = chapter?.pages[0]?.segments[0]?.variants[0];
    // Taranmamış özgün dosya (yuklemeler/) asla okura adres olarak gitmez.
    expect(variant).toMatchObject({
      // Önbellekte depo anahtarı durur; imzalı adres istek anında kurulur.
      webp: "sayfalar/a.webp",
      avif: "sayfalar/a.avif",
    });
    expect(JSON.stringify(chapter)).not.toContain("yuklemeler/");
  });

  it("moderatör onay bekleyen bölümün sayfalarını görür", async () => {
    const { chapterId } = await publicChapter("PENDING_REVIEW");
    const [page] = await addPages(chapterId, ["READY"]);
    const chapter = await getPendingChapter(chapterId);
    expect(chapter?.work.type).toBe("WEBTOON");
    expect(chapter?.pages.map(({ id }) => id)).toEqual([page!.id]);
  });

  it("işlenen sayfanın bölümü worker'a bildirilir", async () => {
    const { chapterId } = await publicChapter("PUBLISHED");
    await addPages(chapterId, ["UPLOADED"]);
    const touched = new Set<string>();
    await processUploadedPages(new Date(), touched);
    expect([...touched]).toEqual([chapterId]);
  });
});

describe("okur sayfa adresi", () => {
  const fileSegments = (pageId: string): PageSegments => [
    {
      ...segments[0]!,
      variants: [
        {
          width: 720,
          height: 1000,
          webp: `sayfalar/${pageId}/0-720-0123456789abcdef.webp`,
          avif: `sayfalar/${pageId}/0-720-0123456789abcdef.avif`,
        },
      ],
    },
  ];

  async function signedPage() {
    const user = await createUser("yazar");
    const chapterId = await visualChapter(user);
    const [page] = await addPages(chapterId, ["READY"]);
    await db.chapterPage.update({
      where: { id: page!.id },
      data: { segments: fileSegments(page!.id) },
    });
    const [signed] = signPages([
      { id: page!.id, segments: fileSegments(page!.id) },
    ]);
    const url = signed!.segments[0]!.variants[0]!.webp;
    return { chapterId, url };
  }

  const fetchPage = (url: string, headers: Record<string, string> = {}) => {
    const request = new NextRequest(new URL(url, "http://localhost"), {
      headers,
    });
    const [page, file] = request.nextUrl.pathname.split("/").slice(3);
    return servePage(request, {
      params: Promise.resolve({ page: page!, file: file! }),
    });
  };

  it("imzalı adres süresince önbelleklenir, eser etiketi taşır", async () => {
    const { url } = await signedPage();
    const response = await fetchPage(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    const maxAge = Number(
      response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1],
    );
    expect(maxAge).toBeGreaterThan(30 * 60 - 5);
    expect(maxAge).toBeLessThanOrEqual(60 * 60);
    expect(response.headers.get("cache-tag")).toMatch(/^eser-/);
  });

  it("imzasız, bozuk imzalı ya da başka siteye gömülü istek verilmez", async () => {
    const { url } = await signedPage();
    const bare = url.split("?")[0]!;
    expect((await fetchPage(bare)).status).toBe(403);
    expect((await fetchPage(url.replace(/s=[^&]+/, "s=x"))).status).toBe(403);
    expect(
      (await fetchPage(url, { "sec-fetch-site": "cross-site" })).status,
    ).toBe(403);
  });

  it("gizlenen bölümün sayfası imza sürse de verilmez", async () => {
    const { chapterId, url } = await signedPage();
    await db.chapter.update({
      where: { id: chapterId },
      data: { hiddenAt: new Date() },
    });
    const response = await fetchPage(url);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("zamanlı kilit", () => {
  it("yalnızca yazar kilitler ve kaldırır", async () => {
    const owner = await createUser("sahip");
    const other = await createUser("baska");
    const chapterId = await visualChapter(owner);
    const unlockAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    expect(
      (
        await setChapterLock(other.id, chapterId, {
          unlockAt,
          unlockPrice: null,
        })
      ).error?.code,
    ).toBe("NOT_FOUND");
    expect(
      (
        await setChapterLock(owner.id, chapterId, {
          unlockAt,
          unlockPrice: null,
        })
      ).error,
    ).toBeNull();
    const locked = await db.chapter.findUniqueOrThrow({
      where: { id: chapterId },
    });
    expect(locked.unlockAt).toEqual(unlockAt);

    await setChapterLock(owner.id, chapterId, {
      unlockAt: null,
      unlockPrice: null,
    });
    const open = await db.chapter.findUniqueOrThrow({
      where: { id: chapterId },
    });
    expect(open.unlockAt).toBeNull();
  });
});
