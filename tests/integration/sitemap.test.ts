import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetDatabase } from "./reset";

// Faz 9 Blok C: site haritası yalnızca herkese açık içeriği verir.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { getSitemapData } = await import("@/server/sitemap");
const now = new Date();

async function work(
  authorId: string,
  slug: string,
  extra: Record<string, unknown> = {},
) {
  return db.work.create({
    data: {
      authorId,
      title: slug,
      slug,
      synopsis: "",
      genreSlug: "dram",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: [
          { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
          { number: 2, title: "", status: "DRAFT" },
        ],
      },
      ...extra,
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

describe("site haritası", () => {
  it("+18, gizli, taslak ve yasaklı yazar içeriği girmez", async () => {
    const [author, banned, silent] = await db.user.createManyAndReturn({
      data: ["yazar", "yasakli", "sessiz"].map((username) => ({
        name: username,
        email: `${username}@example.com`,
        username,
      })),
    });
    await db.user.update({
      where: { id: banned!.id },
      data: { status: "SUSPENDED" },
    });
    await work(author!.id, "acik");
    await work(author!.id, "yetiskin", { ageRating: "AGE_18" });
    await work(author!.id, "gizli", { hiddenAt: now });
    await work(author!.id, "taslak", { status: "DRAFT", publishedAt: null });
    await work(banned!.id, "yasakli-eser");
    await work(silent!.id, "yalniz-yetiskin", { ageRating: "AGE_18" });

    const data = await getSitemapData();
    expect(data.works.map((w) => w.path)).toEqual(["/eser/acik"]);
    expect(data.chapters).toHaveLength(1);
    expect(data.chapters[0]!.path).toMatch(/^\/oku\/acik\//);
    // Yalnızca +18 eseri olan yazar da haritada yer almaz.
    expect(data.authors.map((a) => a.path)).toEqual(["/yazar/yazar"]);
  });
});
