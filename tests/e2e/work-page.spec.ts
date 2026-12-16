import { createHmac, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { appEnv } from "../../playwright.config";
import { createUser, db, fillSignIn } from "./helpers";

test.afterAll(async () => {
  await db.$disconnect();
});

const document = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Deniz çekildi." }] },
  ],
};

async function createWork(authorId: string, published: boolean) {
  const slug = `isik-${randomUUID()}`;
  const now = new Date();
  const work = await db.work.create({
    data: {
      authorId,
      title: "Işık Kulesi",
      slug,
      synopsis: "Denizin çekildiği gün\nbaşlayan bir hikâye.",
      genreSlug: "fantastik",
      ageRating: "AGE_13",
      warnings: ["VIOLENCE"],
      originalConfirmedAt: now,
      ...(published && { status: "PUBLISHED", publishedAt: now }),
      chapters: {
        create: [1, 2].map((number) => ({
          number,
          title: number === 1 ? "İlk Gece" : "Beyaz Yol",
          wordCount: 2,
          ...(published &&
            number === 1 && { status: "PUBLISHED", publishedAt: now }),
          text: { create: { content: document } },
        })),
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  return { ...work, path: `/eser/${slug}` };
}

test("taslak gizlidir, yayımlanınca ve değişince sayfa hemen yenilenir", async ({
  page,
  browser,
}) => {
  const author = await createUser({});
  const work = await createWork(author.id, false);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/yazar/${author.username}`);
  const heading = guest.getByRole("heading", { level: 1 });

  // "Yok" cevabı önbelleğe girer, yayımlanınca yine de görünmeli.
  await guest.goto(work.path);
  await expect(heading).toHaveText("Sayfa bulunamadı");
  await expect(guest.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
  expect(await guest.content()).not.toContain("Işık Kulesi");

  await page.goto(`/studyo/${work.id}/bolum/${work.chapters[0]?.id}`);
  await fillSignIn(page, author.email);
  await page.getByRole("button", { name: "Yayımla" }).click();
  await page.getByRole("button", { name: "Hemen yayımla" }).click();
  await expect(page.getByText("Bu bölüm yayında.")).toBeVisible();

  await guest.reload();
  await expect(heading).toHaveText("Işık Kulesi");
  // Yazar sayfasındaki liste de aynı anda yenilenir.
  const profile = await guest.context().newPage();
  const listed = profile
    .getByRole("main")
    .getByRole("link", { name: "Işık Kulesi" });
  await profile.goto(`/yazar/${author.username}`);
  await expect(listed).toBeVisible();
  await expect(guest.getByText("Şiddet")).toBeVisible();
  const chapters = guest.getByRole("region", { name: "Bölümler" });
  await expect(chapters.getByRole("listitem")).toHaveCount(1);
  await expect(chapters).toContainText("Bölüm 1: İlk Gece");

  // Yayındaki bölümde otomatik kayıt da sayfaya yansır.
  await page.getByRole("textbox", { name: "Bölümün adı" }).fill("Son Gece");
  await expect(
    page.getByRole("status").filter({ hasText: /^Kaydedildi$/ }),
  ).toBeVisible();
  await guest.reload();
  await expect(chapters).toContainText("Bölüm 1: Son Gece");

  await guest.getByRole("link", { name: "Okumaya başla" }).click();
  await expect(heading).toHaveText("Son Gece");
  await expect(guest.getByText("Deniz çekildi.")).toBeVisible();
  await guest.getByRole("link", { name: "Işık Kulesi" }).click();
  await expect(guest).toHaveURL(work.path);

  await page.getByRole("button", { name: "Yayından kaldır" }).click();
  await expect(page.getByText("Bölüm taslağa alındı")).toBeVisible();
  await guest.reload();
  await expect(heading).toHaveText("Sayfa bulunamadı");
  await profile.reload();
  await expect(profile.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(listed).toHaveCount(0);
});

test("veri önbellekten gelir, worker isteğiyle tazelenir", async ({
  page,
  request,
}) => {
  const author = await createUser({});
  const work = await createWork(author.id, true);
  const chapters = page.getByRole("region", { name: "Bölümler" });
  await page.goto(work.path);
  await expect(chapters.getByRole("listitem")).toHaveCount(1);

  // Worker ayrı süreçtir, veritabanını sitenin haberi olmadan değiştirir.
  await db.chapter.update({
    where: { id: work.chapters[1]?.id },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  await page.reload();
  await expect(chapters.getByRole("listitem")).toHaveCount(1);

  const data = { workIds: [work.id] };
  const refused = await request.post("/api/internal/works", {
    data,
    headers: { authorization: "Bearer yanlis" },
  });
  expect(refused.status()).toBe(404);
  const token = createHmac("sha256", appEnv.AUTH_SECRET)
    .update("zindan:internal-api")
    .digest("hex");
  const accepted = await request.post("/api/internal/works", {
    data,
    headers: { authorization: `Bearer ${token}` },
  });
  expect(accepted.status()).toBe(204);
  await page.reload();
  await expect(chapters.getByRole("listitem")).toHaveCount(2);
});

test("paylaşım bilgileri tam, 18 yaş ve üstü eser kapalı", async ({ page }) => {
  const author = await createUser({});
  const work = await createWork(author.id, true);
  const coverKey = `${randomUUID()}.webp`;
  await db.work.update({ where: { id: work.id }, data: { coverKey } });
  await page.goto(work.path);

  const meta = (name: string) =>
    page.locator(`meta[property="${name}"]`).first().getAttribute("content");
  const origin = new URL(page.url()).origin;
  expect(await meta("og:title")).toBe("Işık Kulesi");
  expect(await meta("og:description")).toBe(
    "Denizin çekildiği gün başlayan bir hikâye.",
  );
  expect(await meta("og:image")).toBe(`${origin}/api/covers/${coverKey}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    `${origin}${work.path}`,
  );

  const adult = await createWork(author.id, true);
  await db.work.update({
    where: { id: adult.id },
    data: { ageRating: "AGE_18" },
  });
  await page.goto(adult.path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "18 yaş ve üstü eser",
  );
  expect(await page.content()).not.toContain("Işık Kulesi");
});
