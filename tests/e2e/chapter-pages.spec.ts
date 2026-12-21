import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { makeZip } from "../zip-fixture";
import { createBucket, createUser, db, fillSignIn } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

const image = (color: string) =>
  sharp({ create: { width: 400, height: 600, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

test("görsel bölüm: yükle, işlen, sırala, önizle, sil, yayımla", async ({
  page,
}) => {
  const blocked: string[] = [];
  await page.exposeFunction("onBlocked", (text: string) => blocked.push(text));
  await page.addInitScript(`
    addEventListener("securitypolicyviolation", (event) =>
      window.onBlocked(event.violatedDirective + " " + event.blockedURI));
  `);

  const user = await createUser({});
  const work = await db.work.create({
    data: {
      authorId: user.id,
      title: "Gece Şeridi",
      slug: `gece-seridi-${randomUUID()}`,
      type: "WEBTOON",
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: new Date(),
    },
  });
  const chapter = await db.chapter.create({
    data: { workId: work.id, number: 1, title: "Bir" },
  });
  const url = `/studyo/${work.id}/bolum/${chapter.id}`;

  await page.goto(url);
  await fillSignIn(page, user.email);
  await expect(page.getByRole("heading", { name: "Sayfalar" })).toBeVisible();
  await expect(page.getByText("Bu bölümde henüz sayfa yok.")).toBeVisible();

  // Sayfasız bölüm yayımlanmaz.
  await page.getByRole("button", { name: "Yayımla" }).click();
  await page.getByRole("button", { name: "Hemen yayımla" }).click();
  await expect(page.getByText("Sayfası olmayan bölüm")).toBeVisible();
  await page.keyboard.press("Escape");

  // Ada göre sıralanır; tür dışı dosya tarayıcıda reddedilir.
  await page.getByLabel("dosya seç").setInputFiles([
    { name: "002.jpg", mimeType: "image/jpeg", buffer: await image("#3355aa") },
    { name: "001.jpg", mimeType: "image/jpeg", buffer: await image("#aa3355") },
    { name: "not.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") },
  ]);
  await expect(
    page.getByText("Yalnızca JPEG, PNG ya da WebP yüklenebilir."),
  ).toBeVisible();
  const items = page.getByRole("main").getByRole("listitem");
  await expect(items.filter({ hasText: "Sırada" })).toHaveCount(2);

  // Dosyalar gerçekten depoya gitti; worker'ın işini burada elle yap:
  // parça olarak özgün dosya gösterilir.
  const pages = await db.chapterPage.findMany({
    where: { chapterId: chapter.id },
    orderBy: { position: "asc" },
  });
  expect(pages.map(({ status }) => status)).toEqual(["UPLOADED", "UPLOADED"]);
  for (const stored of pages) {
    await db.chapterPage.update({
      where: { id: stored.id },
      data: {
        status: "READY",
        width: 400,
        height: 600,
        segments: [
          {
            width: 400,
            height: 600,
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
            variants: [
              {
                width: 400,
                height: 600,
                webp: stored.sourceKey,
                avif: stored.sourceKey,
              },
            ],
          },
        ],
      },
    });
  }
  // Sayfa durumu kendiliğinden yenilenir.
  await expect(items.filter({ hasText: "Hazır" })).toHaveCount(2);

  // Klavyeyle sırala: ikinci sayfa başa geçer, odak kaybolmaz.
  await page.getByRole("button", { name: "Sayfa 2: yukarı taşı" }).click();
  await expect(
    page.getByRole("button", { name: "Sayfa 1: aşağı taşı" }),
  ).toBeFocused();
  await expect
    .poll(async () =>
      (
        await db.chapterPage.findMany({
          where: { chapterId: chapter.id },
          orderBy: { position: "asc" },
          select: { id: true },
        })
      ).map(({ id }) => id),
    )
    .toEqual([pages[1]!.id, pages[0]!.id]);

  // Önizleme imzalı adresle depodan okur.
  await page.getByRole("button", { name: "Önizle" }).click();
  const first = page.getByRole("img", { name: "Sayfa 1" });
  await expect(first).toBeVisible();
  await expect
    .poll(() =>
      first.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Önizlemeyi kapat" }).click();

  // Sil, sonra yayımla.
  await page.getByRole("button", { name: "Sayfa 2: sil" }).click();
  await page.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(page.getByText("Sayfa silindi")).toBeVisible();
  await expect(items.filter({ hasText: "Hazır" })).toHaveCount(1);
  // Testte parça dosyası özgün dosyanın kendisi: özgün, webp, avif.
  expect(
    await db.storageGarbage.count({ where: { key: pages[0]!.sourceKey } }),
  ).toBe(3);

  await page.getByRole("button", { name: "Yayımla" }).click();
  await page.getByRole("button", { name: "Hemen yayımla" }).click();
  await expect(
    page.getByText(/Bölüm yayımlandı|onayına gönderildi/),
  ).toBeVisible();
  expect(blocked).toEqual([]);
});

test("ZIP içe aktarma: doğal sıra, güvensiz ve görsel olmayan dosyalar atlanır", async ({
  page,
}) => {
  const user = await createUser({});
  const work = await db.work.create({
    data: {
      authorId: user.id,
      title: "Kara Arşiv",
      slug: `kara-arsiv-${randomUUID()}`,
      type: "MANGA",
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: new Date(),
    },
  });
  const chapter = await db.chapter.create({
    data: { workId: work.id, number: 1, title: "Bir" },
  });
  // Boyutları farklı: depoya hangi sırayla girdikleri bayttan anlaşılır.
  const sized = (width: number, color: string) =>
    sharp({ create: { width, height: 600, channels: 3, background: color } })
      .jpeg()
      .toBuffer();
  const [one, two, ten] = await Promise.all([
    sized(400, "#aa3355"),
    sized(500, "#3355aa"),
    sized(600, "#33aa55"),
  ]);
  const zip = makeZip([
    { name: "bolum/10.jpg", data: ten, store: true },
    { name: "bolum/2.jpg", data: two },
    { name: "bolum/1.jpg", data: one },
    { name: "../kacak.jpg", data: one },
    { name: "bolum/notlar.txt", data: "taslak" },
    { name: "__MACOSX/bolum/._1.jpg", data: "x" },
  ]);

  await page.goto(`/studyo/${work.id}/bolum/${chapter.id}`);
  await fillSignIn(page, user.email);
  await expect(page.getByRole("heading", { name: "Sayfalar" })).toBeVisible();
  await expect(page.getByText("tek ZIP arşivi olarak")).toBeVisible();

  const input = page.getByLabel("dosya seç");
  await input.setInputFiles({
    name: "bozuk.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("bu bir arşiv değil"),
  });
  // Bildirim ve ekran okuyucu duyurusu aynı metni taşır.
  const toasts = page.locator("[data-sonner-toast]");
  await expect(
    toasts.getByText("bozuk.zip: Geçerli bir ZIP arşivi değil ya da bozuk."),
  ).toBeVisible();

  await input.setInputFiles({
    name: "bolum-1.zip",
    mimeType: "application/zip",
    buffer: zip,
  });
  await expect(
    page.getByText(
      "bolum-1.zip: 3 sayfa yükleme sırasına eklendi. 2 dosya alınmadı.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("../kacak.jpg: arşivin dışını gösteren yol"),
  ).toBeVisible();
  await expect(page.getByText("bolum/notlar.txt: görsel değil")).toBeVisible();

  const items = page.getByRole("main").getByRole("listitem");
  await expect(items.filter({ hasText: "Sırada" })).toHaveCount(3);
  // Normal hattan geçti: depoya yüklendi, worker sırasında bekliyor.
  const pages = await db.chapterPage.findMany({
    where: { chapterId: chapter.id },
    orderBy: { position: "asc" },
    select: { status: true, bytes: true, contentType: true },
  });
  expect(pages).toEqual(
    [one, two, ten].map((buffer) => ({
      status: "UPLOADED",
      bytes: buffer.length,
      contentType: "image/jpeg",
    })),
  );
});
