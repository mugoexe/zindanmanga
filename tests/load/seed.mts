// Yük testi verisi: pnpm tsx tests/load/seed.mts
// Yalnızca test veritabanına yazar (TEST_DATABASE_URL). "yuk-" ile başlayan
// eserleri silip yeniden kurar, okunacak adresleri tests/load/targets.json'a yazar.
// Test bitince: pnpm tsx tests/load/seed.mts --clean
import { writeFileSync } from "node:fs";
import { testEnv } from "../test-env";

const WORKS = 20;
const CHAPTERS = 20;
const PARAGRAPHS = 40;

Object.assign(process.env, testEnv("http://localhost:3200", 3125));
const { db } = await import("@/lib/db");

const sentence =
  "Kıyıdaki fener her gece aynı saatte yanar, ama o gece ışık denize değil şehre döndü.";
const paragraph = Array.from({ length: 6 }, () => sentence).join(" ");
const content = {
  type: "doc",
  content: Array.from({ length: PARAGRAPHS }, () => ({
    type: "paragraph",
    content: [{ type: "text", text: paragraph }],
  })),
};

const author = await db.user.upsert({
  where: { username: "yuk_yazar" },
  update: {},
  create: {
    name: "Yük Yazarı",
    email: "yuk_yazar@example.com",
    username: "yuk_yazar",
    emailVerified: true,
    role: "AUTHOR",
  },
});
await db.work.deleteMany({ where: { slug: { startsWith: "yuk-" } } });
if (process.argv.includes("--clean")) {
  await db.user.delete({ where: { id: author.id } });
  console.log("Yük testi verisi silindi.");
  await db.$disconnect();
  process.exit(0);
}

const now = new Date();
const targets = [];
for (let w = 0; w < WORKS; w++) {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: `Yük Eseri ${w + 1}`,
      slug: `yuk-${w + 1}`,
      synopsis: "Yük testi için üretilmiş eser.",
      genreSlug: "fantastik",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: Array.from({ length: CHAPTERS }, (_, c) => ({
          number: c + 1,
          title: `Bölüm ${c + 1}`,
          status: "PUBLISHED" as const,
          publishedAt: now,
          wordCount: PARAGRAPHS * paragraph.split(" ").length,
          text: { create: { content } },
        })),
      },
    },
    include: { chapters: { select: { id: true }, orderBy: { number: "asc" } } },
  });
  targets.push({
    slug: work.slug,
    chapters: work.chapters.map(({ id }) => id),
  });
}
writeFileSync("tests/load/targets.json", JSON.stringify(targets));
console.log(`${WORKS} eser, ${WORKS * CHAPTERS} bölüm hazır.`);
await db.$disconnect();
