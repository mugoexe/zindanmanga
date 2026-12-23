import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db } from "./helpers";

// Faz 9 Blok B: kurulabilir uygulama ve çevrimdışı novel okuma.

test.use({ serviceWorkers: "allow" });

test.afterAll(async () => {
  await db.$disconnect();
});

test("manifest ve simgeler kurulabilirlik için hazır", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { src: string; sizes: string }[];
  };
  expect(body).toMatchObject({
    name: "Zindan",
    display: "standalone",
    start_url: "/",
  });
  expect(body.icons.map((icon) => icon.sizes)).toContain("512x512");
  for (const icon of body.icons) {
    const image = await request.get(icon.src);
    expect(image.headers()["content-type"]).toBe("image/png");
  }
  expect((await request.get("/pwa-icon/64")).status()).toBe(404);
  const worker = await request.get("/sw.js");
  expect(worker.ok()).toBe(true);
});

test("kaydedilen bölüm bağlantı yokken açılır", async ({ page, context }) => {
  const author = await createUser({});
  const now = new Date();
  const slug = `cevrimdisi-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Dağ Yolu",
      slug,
      synopsis: "Özet",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      originalConfirmedAt: now,
      status: "PUBLISHED",
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Sisli Sabah",
          status: "PUBLISHED",
          publishedAt: now,
          text: {
            create: {
              content: {
                type: "doc",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Sis vadiyi örttü." }],
                  },
                ],
              },
            },
          },
        },
      },
    },
    include: { chapters: true },
  });
  const path = `/oku/${slug}/${work.chapters[0]!.id}`;

  await page.goto(path);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole("button", { name: "Çevrimdışına kaydet" }).click();
  await expect(page.getByText("Bölüm bu cihaza kaydedildi")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cihazda kayıtlı" }),
  ).toBeVisible();

  await context.setOffline(true);
  await page.goto(path);
  await expect(page.getByText("Sis vadiyi örttü.")).toBeVisible();

  // Kaydedilmemiş bir sayfa: çevrimdışı sayfası ve kayıtlı bölüm listesi.
  await page.goto("/kesfet");
  await expect(
    page.getByRole("heading", { name: "Çevrimdışı okuma" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Sisli Sabah/ }).click();
  await expect(page.getByText("Sis vadiyi örttü.")).toBeVisible();
  await context.setOffline(false);
});
