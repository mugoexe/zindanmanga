import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createBucket, createUser, db, storedPage } from "./helpers";

test.beforeAll(createBucket);

test.afterAll(async () => {
  await db.$disconnect();
});

const PAGES = 5;

async function createManga() {
  const author = await createUser({});
  const now = new Date();
  const slug = `kara-kule-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug,
      type: "MANGA",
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
  for (const [index, color] of colors.slice(0, PAGES).entries()) {
    await storedPage(first!.id, index, color);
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
  await page.getByRole("heading", { level: 1 }).click();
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
