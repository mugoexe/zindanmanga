import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { createBucket, createUser, db, putFile } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

const HEIGHT = 1600;
const WIDTHS = [720, 1080];

/** Worker'ın ürettiği gibi: sürüm başına webp ve avif, içerikten türeyen ad. */
async function storedPage(chapterId: string, position: number, color: string) {
  const page = await db.chapterPage.create({
    data: {
      chapterId,
      position,
      sourceKey: `yuklemeler/${chapterId}/${position}`,
      contentType: "image/png",
      bytes: 1000,
    },
  });
  const variants = [];
  for (const width of WIDTHS) {
    const height = Math.round((HEIGHT * width) / 720);
    const base = sharp({
      create: { width, height, channels: 3, background: color },
    });
    const name = `sayfalar/${page.id}/0-${width}-${randomBytes(8).toString("hex")}`;
    await putFile(
      `${name}.webp`,
      await base.clone().webp().toBuffer(),
      "image/webp",
    );
    await putFile(
      `${name}.avif`,
      await base.clone().avif().toBuffer(),
      "image/avif",
    );
    variants.push({
      width,
      height,
      webp: `${name}.webp`,
      avif: `${name}.avif`,
    });
  }
  const segments = [
    {
      width: 720,
      height: HEIGHT,
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      variants,
    },
  ];
  await db.chapterPage.update({
    where: { id: page.id },
    data: { status: "READY", width: 720, height: HEIGHT, segments },
  });
  return page.id;
}

async function createVisualWork() {
  const author = await createUser({});
  const now = new Date();
  const slug = `ay-seridi-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Ay Şeridi",
      slug,
      type: "WEBTOON",
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: [1, 2].map((number) => ({
          number,
          title: number === 1 ? "Dolunay" : "Hilal",
          status: "PUBLISHED" as const,
          publishedAt: now,
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  const [first, second] = work.chapters;
  const colors = ["#aa3355", "#3355aa", "#33aa55", "#aaaa33"];
  for (const [index, color] of colors.entries()) {
    await storedPage(first!.id, index * 2, color);
  }
  // İşlenmemiş sayfa okura gösterilmez.
  await db.chapterPage.create({
    data: {
      chapterId: first!.id,
      position: 1,
      sourceKey: `yuklemeler/${first!.id}/gizli`,
      contentType: "image/png",
      bytes: 1000,
      status: "PROCESSING",
    },
  });
  return {
    path: `/eser/${slug}`,
    first: `/oku/${slug}/${first!.id}`,
    second: `/oku/${slug}/${second!.id}`,
  };
}

const percent = (page: Page) =>
  page
    .getByRole("progressbar", { name: "Okuma ilerlemesi" })
    .getAttribute("aria-valuenow")
    .then(Number);

const images = (page: Page) => page.getByRole("main").locator("picture img");

test("görsel bölüm dikey okunur, kaldığı yerden sürer", async ({ page }) => {
  const blocked: string[] = [];
  await page.exposeFunction("onBlocked", (text: string) => blocked.push(text));
  await page.addInitScript(`
    addEventListener("securitypolicyviolation", (event) =>
      window.onBlocked(event.violatedDirective + " " + event.blockedURI));
  `);
  const work = await createVisualWork();
  const served = page.waitForResponse((response) =>
    response.url().includes("/api/pages/"),
  );
  await page.goto(work.first);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dolunay");

  // Dört hazır sayfa, işlenmemiş olan yok; ilk üçü beklemeden yüklenir.
  await expect(images(page)).toHaveCount(4);
  for (const number of [1, 2, 3, 4]) {
    await expect(
      page.getByRole("img", { name: `Sayfa ${number}` }),
    ).toBeAttached();
  }
  const loading = await images(page).evaluateAll((list) =>
    list.map((image) => [
      (image as HTMLImageElement).loading,
      (image as HTMLImageElement).fetchPriority,
    ]),
  );
  expect(loading).toEqual([
    ["eager", "high"],
    ["eager", "auto"],
    ["eager", "auto"],
    ["lazy", "auto"],
  ]);
  const response = await served;
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("immutable");
  await expect
    .poll(() =>
      images(page)
        .first()
        .evaluate(
          (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
        ),
    )
    .toBe(true);

  // Taranmamış özgün dosyalar bu adresten okunamaz.
  const original = await page.request.get(
    `/api/pages/${randomUUID()}/..%2F..%2Fyuklemeler%2Fx`,
  );
  expect(original.status()).toBe(404);

  // Veri tasarrufu: yalnızca en küçük sürüm istenir.
  await page.getByRole("button", { name: "Görünüm" }).click();
  await expect(page.getByText("Yazı boyutu")).toHaveCount(0);
  await page
    .getByRole("group", { name: "Veri tasarrufu" })
    .getByText("Açık", { exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect
    .poll(() => images(page).first().getAttribute("srcset"))
    .not.toContain("1080w");

  // İlerleme: üçüncü sayfaya inilir, geri gelince oradan sürer.
  await page
    .getByRole("img", { name: "Sayfa 3" })
    .evaluate((element) => element.scrollIntoView());
  await expect.poll(() => percent(page)).toBeGreaterThan(40);
  const before = await percent(page);

  await page.goto(work.path);
  await page.getByRole("link", { name: "Devam et: Bölüm 1" }).click();
  await expect(page).toHaveURL(work.first);
  await expect(page.getByText("Kaldığın yerden devam ediyorsun")).toBeVisible();
  await expect
    .poll(async () => Math.abs((await percent(page)) - before))
    .toBeLessThanOrEqual(2);
  // Ayar çerezde kalır.
  expect(await images(page).first().getAttribute("srcset")).not.toContain(
    "1080w",
  );

  // Sonraki bölüme geçiş; sayfası olmayan bölüm boş kalmaz.
  await page.getByRole("link", { name: "Sonraki bölüm" }).click();
  await expect(page).toHaveURL(work.second);
  await expect(
    page.getByText("Bu bölümün sayfaları şu an hazırlanıyor."),
  ).toBeVisible();
  expect(blocked).toEqual([]);
});
