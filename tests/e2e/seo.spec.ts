import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, db } from "./helpers";

// Faz 9 Blok C: site haritası, robots, yapılandırılmış veri ve kartlar.

test.afterAll(async () => {
  await db.$disconnect();
});

test("site haritası açık eseri verir, +18 eseri vermez", async ({
  page,
  request,
}) => {
  const author = await createUser({});
  const now = new Date();
  const make = (slug: string, ageRating: "GENERAL" | "AGE_18") =>
    db.work.create({
      data: {
        authorId: author.id,
        title: "Kuzey Rüzgârı",
        slug,
        synopsis: "Rüzgâr </script> esti.",
        genreSlug: "fantastik",
        ageRating,
        originalConfirmedAt: now,
        status: "PUBLISHED",
        publishedAt: now,
      },
    });
  const open = `seo-${randomUUID()}`;
  const adult = `seo-yetiskin-${randomUUID()}`;
  await Promise.all([make(open, "GENERAL"), make(adult, "AGE_18")]);

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("Disallow: /hesap");
  expect(robots).toMatch(/Sitemap: .+\/sitemap\.xml/);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/eser/${open}</loc>`);
  expect(sitemap).not.toContain(adult);

  await page.goto(`/eser/${open}`);
  const [raw] = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  const data = JSON.parse(raw ?? "{}") as Record<string, unknown>;
  expect(data).toMatchObject({
    "@type": "Book",
    name: "Kuzey Rüzgârı",
    description: "Rüzgâr </script> esti.",
  });
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute(
    "content",
    "book",
  );

  // Görseli olmayan sayfa varsayılan paylaşım kartını kullanır.
  await page.goto("/kesfet");
  const image = await page
    .locator('meta[property="og:image"]')
    .first()
    .getAttribute("content");
  expect(image).toContain("opengraph-image");
  const png = await request.get(new URL(image!).pathname);
  expect(png.headers()["content-type"]).toBe("image/png");
});
