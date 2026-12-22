import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { createBucket, createUser, db, storedPage } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

const PAGES = 5;

async function createManga(type: "MANGA" | "WEBTOON" = "MANGA", count = PAGES) {
  const author = await createUser({});
  const now = new Date();
  const slug = `kara-kule-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug,
      type,
      synopsis: "",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: [1, 2].map((number) => ({
          number,
          title: number === 1 ? "Kapı" : "Merdiven",
          status: "PUBLISHED" as const,
          publishedAt: now,
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  const [first, second] = work.chapters;
  const colors = ["#aa3355", "#3355aa", "#33aa55", "#aaaa33", "#5533aa"];
  for (let index = 0; index < count; index++) {
    await storedPage(first!.id, index, colors[index % colors.length]!);
  }
  await storedPage(second!.id, 0, "#333333");
  return { first: `/oku/${slug}/${first!.id}` };
}

const counter = (page: Page) =>
  page.getByRole("main").getByText(/^Sayfa \d+(-\d+)? \/ \d+$/);

async function choose(page: Page, group: string, option: string) {
  await page.getByRole("button", { name: "Görünüm" }).click();
  await page
    .getByRole("group", { name: group })
    .getByText(option, { exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: group })).toBeHidden();
  // Seçim düğmesinde oklar seçimi değiştirir; okur önce sayfaya döner.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
}

test("manga sayfa sayfa okunur: yön, çift sayfa, dokunma, yakınlaştırma, kalınan yer", async ({
  page,
}) => {
  const manga = await createManga();
  await page.setViewportSize({ width: 412, height: 860 });
  await page.goto(manga.first);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kapı");
  await expect(counter(page)).toHaveText(`Sayfa 1 / ${PAGES}`);
  await expect(page.getByRole("img", { name: "Sayfa 1" })).toBeVisible();
  // Yalnızca görünen sayfa okunur; sonrakiler gizli önden iner.
  await expect(page.getByRole("img", { name: "Sayfa 2" })).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .filter(({ name }) => name.includes("/api/pages/")).length,
      ),
    )
    .toBeGreaterThanOrEqual(4);

  // Varsayılan sağdan sola: sol ok ilerletir, sağ ok geri götürür.
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText(`Sayfa 2 / ${PAGES}`);
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`Sayfa 1 / ${PAGES}`);
  await expect(
    page.getByRole("button", { name: "Önceki sayfa" }),
  ).toBeDisabled();

  // Soldan sağa: sağ ok, sağdaki düğme, sola kaydırma ilerletir.
  await choose(page, "Okuma yönü", "Soldan sağa");
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`Sayfa 2 / ${PAGES}`);
  await page.getByRole("button", { name: "Sonraki sayfa" }).click();
  await expect(counter(page)).toHaveText(`Sayfa 3 / ${PAGES}`);
  const stage = page.getByRole("img", { name: "Sayfa 3" });
  await stage.evaluate((image) => image.scrollIntoView({ block: "center" }));
  const box = (await stage.boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x + 80, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - 80, middle.y, { steps: 5 });
  await page.mouse.up();
  await expect(counter(page)).toHaveText(`Sayfa 4 / ${PAGES}`);
  // Sol kenara dokunmak geri götürür.
  await page.mouse.click(8, middle.y);
  await expect(counter(page)).toHaveText(`Sayfa 3 / ${PAGES}`);

  // Yakınlaştırınca sürükleme sayfayı çevirmez; çevirince yakınlık sıfırlanır.
  const zoom = page.getByRole("button", { name: "Yakınlaştır" });
  await zoom.click();
  await expect(
    page.getByRole("button", { name: "Uzaklaştır" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(middle.x + 80, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - 80, middle.y, { steps: 5 });
  await page.mouse.up();
  await expect(counter(page)).toHaveText(`Sayfa 3 / ${PAGES}`);
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`Sayfa 4 / ${PAGES}`);
  await expect(page.getByRole("button", { name: "Yakınlaştır" })).toBeVisible();

  // Kalınan yer ve yön tercihi yenileyince sürer.
  await expect
    .poll(() =>
      page
        .getByRole("progressbar", { name: "Okuma ilerlemesi" })
        .getAttribute("aria-valuenow"),
    )
    .toBe("75");
  await page.waitForTimeout(1800);
  await page.reload();
  await expect(page.getByText("Kaldığın yerden devam ediyorsun")).toBeVisible();
  await expect(counter(page)).toHaveText(`Sayfa 4 / ${PAGES}`);
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`Sayfa 5 / ${PAGES}`);

  // Son sayfadan sonra bölüm sonu: sonraki bölüm bağlantısı.
  await page.getByRole("button", { name: "Bölüm sonuna git" }).click();
  await expect(
    page.getByRole("link", { name: /Sonraki bölüm/ }).first(),
  ).toBeInViewport();

  // Geniş ekranda çift sayfa: kapak tek, sonrası karşılıklı.
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.evaluate(() => scrollTo({ top: 0 }));
  await choose(page, "Sayfa düzeni", "Çift sayfa");
  await expect(counter(page)).toHaveText(`Sayfa 4-5 / ${PAGES}`);
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText(`Sayfa 2-3 / ${PAGES}`);
  await expect(page.getByRole("img", { name: "Sayfa 2" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Sayfa 3" })).toBeVisible();
});

test("okuma biçimi: dikeye geçince yer korunur, tercih webtoonda da geçerli", async ({
  page,
}) => {
  const manga = await createManga();
  await page.setViewportSize({ width: 412, height: 860 });
  await page.goto(manga.first);
  await expect(counter(page)).toHaveText(`Sayfa 1 / ${PAGES}`);
  // Sayaç sunucudan gelir; ilk tuş, okuyucu tarayıcıda canlanınca tutar.
  await expect(async () => {
    await page.keyboard.press("ArrowLeft");
    await expect(counter(page)).toHaveText(`Sayfa 2 / ${PAGES}`, {
      timeout: 500,
    });
  }).toPass();
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText(`Sayfa 3 / ${PAGES}`);

  // Dikey: bütün sayfalar alt alta, okur üçüncü sayfanın hizasında.
  await choose(page, "Okuma biçimi", "Dikey");
  await expect(counter(page)).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Sayfa \d+$/ })).toHaveCount(
    PAGES,
  );
  await expect(page.getByRole("img", { name: "Sayfa 3" })).toBeInViewport();
  await expect
    .poll(() =>
      page
        .getByRole("progressbar", { name: "Okuma ilerlemesi" })
        .getAttribute("aria-valuenow"),
    )
    .toBe("50");

  // Geri dönünce aynı sayfa.
  await choose(page, "Okuma biçimi", "Sayfa sayfa");
  await expect(counter(page)).toHaveText(`Sayfa 3 / ${PAGES}`);

  // Tercih bütün görsel bölümlerde geçerli: webtoon da sayfa sayfa açılır.
  const webtoon = await createManga("WEBTOON");
  await page.goto(webtoon.first);
  await expect(counter(page)).toHaveText(`Sayfa 1 / ${PAGES}`);
  await choose(page, "Okuma biçimi", "Esere göre");
  await expect(counter(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("img", { name: /^Sayfa \d+$/ })).toHaveCount(
    PAGES,
  );
  await expect(counter(page)).toHaveCount(0);
});

test("sayfa çevirme yavaş telefonda akıcı: önden inen sayfa beklemeden çizilir", async ({
  browser,
}) => {
  // Kısıtlı ağ ve işlemciyle on iki sayfa: CI makinesinde 30 saniyeyi aşabiliyor.
  test.setTimeout(90_000);
  const FLIPS = 10;
  const manga = await createManga("MANGA", FLIPS + 2);
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(manga.first);
  await expect(counter(page)).toHaveText(`Sayfa 1 / ${FLIPS + 2}`);

  const times: number[] = [];
  for (let flip = 0; flip < FLIPS; flip++) {
    // Okur sayfaya bakarken sonrakiler iner; gerçek okuma hızından yavaş değil.
    await page.waitForTimeout(800);
    times.push(
      await page.evaluate(async (number) => {
        const started = performance.now();
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
        );
        const frame = () => new Promise(requestAnimationFrame);
        for (;;) {
          await frame();
          const image = document.querySelector<HTMLImageElement>(
            `img[alt="Sayfa ${number}"]`,
          );
          if (image?.complete && image.naturalWidth > 0) {
            await image.decode();
            await frame();
            return performance.now() - started;
          }
        }
      }, flip + 2),
    );
  }
  await expect(counter(page)).toHaveText(`Sayfa ${FLIPS + 1} / ${FLIPS + 2}`);
  const sorted = [...times].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  console.info(
    "çevirme ölçümü:",
    JSON.stringify({
      medianMs: Math.round(median),
      maxMs: Math.round(sorted.at(-1)!),
    }),
  );
  // 100 ms altı anlık sayılır; yavaş işlemcide 4 kat pay.
  expect(median).toBeLessThan(400);
  expect(sorted.at(-1)!).toBeLessThan(1000);
  await context.close();
});
