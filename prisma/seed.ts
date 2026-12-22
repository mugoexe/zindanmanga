import { sampleProducts } from "./sample-products";
import { sampleWorks, toWorkData } from "./sample-works";
import { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { assertLocalDatabase } from "@/lib/security/local-database";
import { hashPassword } from "@/lib/security/password";
import { slugify } from "@/lib/slug";

// example.com gerçek kişilere ait olamayacak, örneklere ayrılmış bir alan adıdır.
const users = [
  { username: "yonetici", name: "Yönetici", role: Role.ADMIN },
  { username: "moderator", name: "Moderatör", role: Role.MODERATOR },
  { username: "deniz_yazar", name: "Deniz", role: Role.AUTHOR },
  { username: "okur_bir", name: "Birinci Okur", role: Role.READER },
  { username: "okur_iki", name: "İkinci Okur", role: Role.READER },
];

async function main(): Promise<void> {
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV);

  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD tanımlı değil.");

  for (const { username, name, role } of users) {
    const email = `${username}@example.com`;
    // Yeniden çalıştırılabilir: var olan hesap örnek hâline döner.
    const user = await db.user.upsert({
      where: { email },
      update: { username, name, role, emailVerified: true },
      create: { email, username, name, role, emailVerified: true },
    });
    const key = { providerId: "credential", accountId: user.id };
    const hash = await hashPassword(password);
    await db.account.upsert({
      where: { providerId_accountId: key },
      update: { password: hash },
      create: { ...key, userId: user.id, password: hash },
    });
  }
  console.log(`${users.length} örnek kullanıcı hazır.`);

  // Ürün eseri tutar (Restrict): örnek eserler yeniden kurulmadan önce kalkar.
  await db.product.deleteMany({
    where: { slug: { in: sampleProducts.map(({ slug }) => slug) } },
  });
  await seedWorks();
  console.log(`${sampleWorks.length} örnek eser hazır.`);
  await seedProducts();
  console.log(`${sampleProducts.length} örnek ürün hazır.`);
}

async function seedProducts(): Promise<void> {
  const now = new Date();
  for (const sample of sampleProducts) {
    const work = sample.workTitle
      ? await db.work.findUniqueOrThrow({
          where: { slug: slugify(sample.workTitle) },
          select: { id: true, authorId: true },
        })
      : null;
    // Örnekte onay yayımlanan ürün için kayıtlıdır; gerçekte belgeyle gelir.
    const license =
      work && sample.published
        ? {
            licensedById: work.authorId,
            licensedAt: now,
            licenseReference: "Örnek veri: yazarın yazılı onayı",
          }
        : {};
    await db.product.create({
      data: {
        slug: sample.slug,
        name: sample.name,
        description: sample.description,
        category: sample.category,
        workId: work?.id,
        ...license,
        ...(sample.published
          ? { status: "PUBLISHED" as const, publishedAt: now }
          : {}),
        variants: {
          create: sample.variants.map((variant, position) => ({
            ...variant,
            position,
          })),
        },
      },
    });
  }
}

async function seedWorks(): Promise<void> {
  const [author, reader] = await Promise.all(
    ["deniz_yazar", "okur_bir"].map((username) =>
      db.user.findUniqueOrThrow({ where: { username } }),
    ),
  );
  if (!author || !reader) return;

  const now = new Date();
  for (const sample of sampleWorks) {
    // Yalnızca bu yazarın aynı adresli örneği silinip baştan kurulur.
    await db.work.deleteMany({
      where: { slug: slugify(sample.title), authorId: author.id },
    });
    const work = await db.work.create({
      data: toWorkData(author.id, sample, now),
      include: { chapters: { orderBy: { number: "asc" } } },
    });
    const chapter = work.chapters[0];
    if (!sample.published || !chapter) continue;

    const key = { userId: reader.id, workId: work.id };
    await db.libraryItem.create({ data: key });
    await db.readingProgress.create({
      data: { ...key, chapterId: chapter.id, position: 400 },
    });
  }
}

try {
  await main();
} finally {
  await db.$disconnect();
}
