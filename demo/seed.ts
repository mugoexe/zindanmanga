import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  paginateListObjectsV2,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Prisma } from "@/generated/prisma/client";
import type { OrderStatus } from "@/generated/prisma/enums";
import { countWords } from "@/lib/chapter-document";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { PRODUCT_IMAGE_SIZE } from "@/lib/images";
import { orderAmounts } from "@/lib/money";
import { TERMS_VERSION } from "@/lib/orders";
import { PREMIUM_PLANS } from "@/lib/premium";
import { istanbulDay } from "@/lib/reading-streak";
import { redis } from "@/lib/redis";
import { assertLocalDatabase } from "@/lib/security/local-database";
import { hashPassword } from "@/lib/security/password";
import { shippingKurus } from "@/lib/shipping";
import { slugify } from "@/lib/slug";
import { putObject } from "@/lib/storage";
import { DEFAULT_FEE_PERCENT, splitEarning } from "@/lib/tips";
import { findPack, WALLET_TERMS_VERSION } from "@/lib/tokens";
import { recordAudit } from "@/lib/audit";
import { addTerm } from "@/server/content-filter";
import { submitClaim } from "@/server/copyright";
import { refreshAllListings } from "@/server/listings";
import {
  decide,
  findTarget,
  notifyDecision,
  setHidden,
} from "@/server/moderation";
import {
  announceChapters,
  notifyFollower,
  notifyReply,
} from "@/server/notifications";
import { processUploadedPages } from "@/server/page-processing";
import { saveSettings } from "@/server/settings";
import { creditTokens } from "@/server/wallet";
import { resetDatabase } from "../tests/integration/reset";
import { avatar, comicPage, cover, productPhoto } from "./art";
import {
  comments,
  products,
  reviews,
  works,
  type DemoChapter,
} from "./content";
import { emailOf, people, STAFF_ROLES } from "./people";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = new Date();
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const later = (days: number) => ago(-days);
const step = (text: string) => console.log(`- ${text}`);

const userIds = new Map<string, string>();
const workIds = new Map<string, string>();
const find = (map: Map<string, string>, key: string): string => {
  const id = map.get(key);
  if (!id) throw new Error(`Demo verisinde yok: ${key}`);
  return id;
};
const user = (username: string) => find(userIds, username);
const work = (title: string) => find(workIds, title);

async function storeWebp(folder: string, image: Buffer): Promise<string> {
  const name = `${randomUUID()}.webp`;
  await putObject(`${folder}/${name}`, image, "image/webp");
  return name;
}

// ---------------------------------------------------------------- hazırlık

async function emptyDemo(): Promise<void> {
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV);
  const isDemo =
    new URL(process.env.DATABASE_URL ?? "").pathname === "/zindan_demo" &&
    new URL(env.REDIS_URL).pathname === "/2" &&
    env.STORAGE_BUCKET === "zindan-demo";
  if (!isDemo) {
    throw new Error("Bu betik yalnızca demo verisini kurar: pnpm demo:kur");
  }
  await resetDatabase();
  await redis.flushdb();

  const Bucket = env.STORAGE_BUCKET;
  const client = new S3Client({
    endpoint: env.STORAGE_ENDPOINT,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
  });
  await client
    .send(new CreateBucketCommand({ Bucket }))
    .catch((error: Error) => {
      if (!error.name.startsWith("BucketAlready")) throw error;
    });
  for await (const { Contents } of paginateListObjectsV2(
    { client },
    { Bucket },
  )) {
    for (const { Key } of Contents ?? []) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    }
  }
}

// ---------------------------------------------------------------- kişiler

async function seedPeople(): Promise<void> {
  const password = await hashPassword(process.env.SEED_PASSWORD ?? "");
  for (const [index, person] of people.entries()) {
    const image = await storeWebp(
      "avatars",
      await avatar(person.name, index * 47),
    );
    const isStaff = STAFF_ROLES.includes(person.role);
    const { id } = await db.user.create({
      data: {
        email: emailOf(person.username),
        emailVerified: true,
        username: person.username,
        name: person.name,
        image: `/api/avatars/${image}`,
        role: person.role,
        adultConfirmedAt: person.adult ? ago(90) : null,
        termsAcceptedAt: ago(120 - index),
        termsVersion: TERMS_VERSION,
        createdAt: ago(120 - index),
        twoFactorEnabled: isStaff,
        profile: {
          create: {
            bio: person.bio,
            showActivity: ["okur_bir", "elif_okur"].includes(person.username),
          },
        },
      },
    });
    userIds.set(person.username, id);
    await db.account.create({
      data: { userId: id, providerId: "credential", accountId: id, password },
    });
    if (!isStaff) continue;
    // Ekip iki aşamalı girişsiz çalışamaz. Kodu demo paneli gösterir.
    const seal = (data: string) =>
      symmetricEncrypt({ key: env.AUTH_SECRET, data });
    await db.twoFactor.create({
      data: {
        userId: id,
        secret: await seal(generateRandomString(32)),
        backupCodes: await seal("[]"),
      },
    });
  }
}

// ---------------------------------------------------------------- eserler

const toDocument = (paragraphs: string[]) => ({
  type: "doc",
  content: paragraphs.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

function chapterState(
  { state }: DemoChapter,
  publishedAt: Date,
): Partial<Prisma.ChapterUncheckedCreateInput> {
  const live = { status: "PUBLISHED" as const, publishedAt };
  switch (state?.kind) {
    case undefined:
      return live;
    case "paid":
      return { ...live, unlockPrice: state.price };
    case "early":
      return {
        ...live,
        unlockAt: later(state.days),
        unlockPrice: state.price,
      };
    case "scheduled":
      return {
        status: "SCHEDULED",
        publishAt: new Date(now.getTime() + state.minutes * 60_000),
      };
    case "draft":
      return { status: "DRAFT" };
    case "review":
      return { status: "PENDING_REVIEW" };
  }
}

const COMIC = {
  WEBTOON: { width: 900, panelHeight: 780 },
  MANGA: { width: 1000, panelHeight: 730 },
  MANHUA: { width: 1000, panelHeight: 730 },
  NOVEL: { width: 900, panelHeight: 700 },
};

async function seedWorks(): Promise<void> {
  for (const [index, sample] of works.entries()) {
    const authorId = user(sample.author);
    const authorName =
      people.find(({ username }) => username === sample.author)?.name ?? "";
    const isLive = sample.chapters.some(
      ({ state }) => !state || ["paid", "early"].includes(state.kind),
    );
    // Listede sonra gelen eser daha yenidir.
    const firstDay = 80 - index * 5;
    const { id: workId } = await db.work.create({
      data: {
        authorId,
        type: sample.type,
        title: sample.title,
        slug: slugify(sample.title),
        synopsis: sample.synopsis,
        genreSlug: sample.genre,
        coverKey: await storeWebp(
          "covers",
          await cover(sample.scene, sample.title, authorName),
        ),
        ageRating: sample.age,
        warnings: sample.warnings,
        stage: sample.stage,
        status: isLive ? "PUBLISHED" : "DRAFT",
        publishedAt: isLive ? ago(firstDay) : null,
        originalConfirmedAt: ago(firstDay),
        createdAt: ago(firstDay + 2),
      },
    });
    workIds.set(sample.title, workId);
    for (const [position, name] of sample.tags.entries()) {
      const tag = await db.tag.upsert({
        where: { slug: slugify(name) },
        create: { slug: slugify(name), name },
        update: {},
      });
      await db.workTag.create({ data: { workId, tagId: tag.id, position } });
    }

    const liveCount = sample.chapters.filter(
      ({ state }) => !state || ["paid", "early"].includes(state.kind),
    ).length;
    const gap = (firstDay - 8) / Math.max(liveCount, 1);
    for (const [chapterIndex, chapter] of sample.chapters.entries()) {
      const isLast = chapterIndex === liveCount - 1;
      const publishedAt = isLast
        ? ago(0.2 + index * 0.4)
        : ago(firstDay - chapterIndex * gap);
      const text = chapter.text ?? [];
      const content = toDocument(text);
      const row = await db.chapter.create({
        data: {
          workId,
          number: chapterIndex + 1,
          title: chapter.title,
          authorNote: chapter.note,
          wordCount: countWords(text.join(" ")),
          ...chapterState(chapter, publishedAt),
          // Son bölüm duyurulmamış kalır: takipçi bildirimi aşağıda gerçek
          // duyuru işiyle yazılır.
          announcedAt: chapterIndex < liveCount - 1 ? publishedAt : null,
          ...(chapter.text && { text: { create: { content } } }),
        },
      });
      if (sample.title === "Tuz Haritacısı" && chapterIndex === 0) {
        for (const count of [1, 3]) {
          const draft = text.slice(0, count);
          await db.chapterVersion.create({
            data: {
              chapterId: row.id,
              content: toDocument(draft),
              wordCount: countWords(draft.join(" ")),
              createdAt: ago(firstDay + 2 - count / 2),
            },
          });
        }
      }
      let first = 0;
      for (const [pageIndex, panels] of (chapter.pages ?? []).entries()) {
        const image = await comicPage(sample.scene, panels, {
          ...COMIC[sample.type],
          first,
        });
        first += panels.length;
        const sourceKey = `yuklemeler/${authorId}/${randomUUID()}`;
        await putObject(sourceKey, image, "image/png");
        await db.chapterPage.create({
          data: {
            chapterId: row.id,
            position: pageIndex + 1,
            sourceKey,
            contentType: "image/png",
            bytes: image.length,
            status: "UPLOADED",
          },
        });
      }
      if (row.status === "PUBLISHED") {
        await db.chapterView.create({
          data: {
            chapterId: row.id,
            workId,
            count: Math.round((sample.views * 40) / (chapterIndex + 1.4)),
          },
        });
      }
    }
    if (isLive) {
      await db.workViewDay.createMany({
        data: Array.from({ length: Math.min(firstDay, 30) }, (_, day) => ({
          workId,
          day: istanbulDay(ago(day)),
          count: Math.max(
            1,
            Math.round(sample.views * (1 + 0.35 * Math.sin(day * 1.7 + index))),
          ),
        })),
      });
    }
    if (sample.pick) {
      await db.editorPick.create({
        data: { workId, editorId: user("editor"), createdAt: ago(20 - index) },
      });
    }
  }
}

async function processPages(): Promise<void> {
  // Sayfayı alan süreç onu kilitler, birkaç işçi birlikte çalışabilir.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while ((await processUploadedPages(new Date())) > 0);
    }),
  );
  const bad = await db.chapterPage.count({
    where: { status: { not: "READY" } },
  });
  if (bad > 0) throw new Error(`${bad} çizgi sayfa işlenemedi.`);
}

// ---------------------------------------------------------------- topluluk

const chapterOf = (title: string, number: number) =>
  db.chapter.findFirstOrThrow({ where: { workId: work(title), number } });

async function seedCommunity(): Promise<void> {
  for (const [username, title, score, review] of reviews) {
    await db.rating.create({
      data: { userId: user(username), workId: work(title), score, review },
    });
  }
  for (const [index, item] of comments.entries()) {
    const workId = work(item.work);
    const chapterId = item.chapter
      ? (await chapterOf(item.work, item.chapter)).id
      : null;
    const parent = await db.comment.create({
      data: {
        workId,
        chapterId,
        userId: user(item.user),
        body: item.body,
        isSpoiler: item.spoiler,
        createdAt: ago(9 - index),
        reactions: {
          create: (item.likes ?? []).map((name) => ({ userId: user(name) })),
        },
      },
    });
    for (const [order, [username, body]] of (item.replies ?? []).entries()) {
      const reply = await db.comment.create({
        data: {
          workId,
          chapterId,
          parentId: parent.id,
          userId: user(username),
          body,
          createdAt: ago(8.6 - index - order * 0.1),
        },
      });
      await db.$transaction((tx) =>
        notifyReply(tx, {
          userId: parent.userId,
          actorId: reply.userId,
          commentId: reply.id,
          workId,
        }),
      );
    }
  }

  const follows: [string, string[], string[]][] = [
    [
      "okur_bir",
      ["deniz_yazar", "ada_cizer"],
      ["Kül Defteri", "Rüzgâr Postanesi"],
    ],
    ["okur_iki", ["deniz_yazar"], ["Çatı Katı Kedileri"]],
    ["elif_okur", ["deniz_yazar", "kerem_kalem", "selin_kurgu"], []],
    ["can_t", ["deniz_yazar", "kerem_kalem"], []],
    ["mina", ["ada_cizer"], ["Tuz Haritacısı"]],
    ["ada_cizer", ["deniz_yazar"], []],
  ];
  for (const [username, authors, titles] of follows) {
    const userId = user(username);
    for (const author of authors) {
      const authorId = user(author);
      await db.follow.create({ data: { userId, authorId } });
      await db.$transaction((tx) =>
        notifyFollower(tx, { userId: authorId, actorId: userId }),
      );
    }
    for (const title of titles) {
      await db.follow.create({ data: { userId, workId: work(title) } });
    }
  }

  // [kullanıcı, eser, bölüm, konum (binde)]
  const progress: [string, string, number, number][] = [
    ["okur_bir", "Tuz Haritacısı", 3, 420],
    ["okur_bir", "Çatı Katı Kedileri", 1, 650],
    ["okur_bir", "Paslı Yörünge", 3, 1000],
    ["okur_bir", "Kül Defteri", 2, 300],
    ["okur_iki", "Tuz Haritacısı", 4, 1000],
    ["okur_iki", "Son Vapur 23.40", 2, 500],
    ["elif_okur", "Kül Defteri", 3, 1000],
    ["elif_okur", "Tuz Haritacısı", 4, 1000],
    ["mina", "Çatı Katı Kedileri", 2, 200],
  ];
  for (const [
    index,
    [username, title, number, position],
  ] of progress.entries()) {
    const key = { userId: user(username), workId: work(title) };
    await db.libraryItem.create({
      data: { ...key, createdAt: ago(20 - index) },
    });
    await db.readingProgress.create({
      data: {
        ...key,
        chapterId: (await chapterOf(title, number)).id,
        position,
        updatedAt: ago(0.1 + index * 0.3),
      },
    });
  }
  await db.libraryItem.create({
    data: { userId: user("okur_bir"), workId: work("Neon Balıkçı") },
  });
  for (const [username, days] of [
    ["okur_bir", 12],
    ["elif_okur", 40],
    ["okur_iki", 3],
  ] as const) {
    await db.readingDay.createMany({
      data: Array.from({ length: days }, (_, day) => ({
        userId: user(username),
        day: istanbulDay(ago(day)),
      })),
    });
  }

  const lists: [string, string, string, boolean, string[]][] = [
    [
      "elif_okur",
      "Bir oturuşta biter",
      "Tek akşamda okunan, tadı kalan kısa hikâyeler.",
      true,
      ["Son Vapur 23.40", "Paslı Yörünge", "Mahallenin Son Berberi"],
    ],
    [
      "okur_bir",
      "Şehir ve deniz",
      "İçinden su geçen hikâyeler.",
      true,
      ["Tuz Haritacısı", "Neon Balıkçı", "Son Vapur 23.40"],
    ],
    [
      "okur_bir",
      "Sonra okuyacağım",
      "Yalnızca bana görünür.",
      false,
      ["Yeşim Kapı", "Rüzgâr Postanesi"],
    ],
  ];
  for (const [owner, title, description, isPublic, titles] of lists) {
    await db.readingList.create({
      data: {
        ownerId: user(owner),
        title,
        description,
        isPublic,
        items: { create: titles.map((name) => ({ workId: work(name) })) },
      },
    });
  }
  // Özet e-postası açık: demo başlayınca worker posta kutusuna gönderir.
  await db.notificationSettings.create({
    data: {
      userId: user("okur_bir"),
      emailDigest: true,
      digestTriedAt: ago(2),
      digestedUntil: ago(2),
    },
  });
  await announceChapters();
}

// ---------------------------------------------------------------- jeton

async function buyTokens(username: string, packId: string, at: Date) {
  const pack = findPack(packId);
  if (!pack) throw new Error(`Paket yok: ${packId}`);
  const userId = user(username);
  await db.$transaction(async (tx) => {
    const { id } = await tx.tokenPurchase.create({
      data: {
        userId,
        packId,
        tokens: pack.tokens,
        priceKurus: pack.priceKurus,
        status: "PAID",
        contactEmail: emailOf(username),
        paymentRef: `demo-${randomUUID().slice(0, 12)}`,
        paidAt: at,
        waiverAcceptedAt: at,
        termsVersion: WALLET_TERMS_VERSION,
        createdAt: at,
      },
    });
    await creditTokens(tx, {
      userId,
      amount: pack.tokens,
      kind: "PURCHASE",
      key: `purchase:${id}`,
      purchaseId: id,
    });
  });
}

type Tx = Prisma.TransactionClient;

/**
 * Geçmiş tarihli harcama. Uygulamanın işlevleri hep "şimdi" yazar ve kayıt
 * sonradan değiştirilemez; kazanç grafiği aylara yayılsın diye burada yazılır.
 */
async function spend(
  username: string,
  amount: number,
  key: string,
  createdAt: Date,
  then: (tx: Tx, walletTxId: string, userId: string) => Promise<void>,
): Promise<void> {
  const userId = user(username);
  await db.$transaction(async (tx) => {
    const { balance } = await tx.wallet.update({
      where: { userId },
      data: { balance: { decrement: amount } },
    });
    const { id } = await tx.walletTx.create({
      data: {
        userId,
        kind: "SPEND",
        amount: -amount,
        balanceAfter: balance,
        key: `${key}:${userId}`,
        createdAt,
      },
    });
    await then(tx, id, userId);
  });
}

const earning = (gross: number) => ({
  gross,
  feePercent: DEFAULT_FEE_PERCENT,
  ...splitEarning(gross, DEFAULT_FEE_PERCENT),
});

async function unlock(
  username: string,
  title: string,
  number: number,
  at: Date,
) {
  const chapter = await chapterOf(title, number);
  const price = chapter.unlockPrice ?? 0;
  const { authorId } = await db.work.findUniqueOrThrow({
    where: { id: chapter.workId },
  });
  const key = `unlock:${chapter.id}`;
  await spend(username, price, key, at, async (tx, walletTxId, userId) => {
    const { id } = await tx.chapterUnlock.create({
      data: { userId, chapterId: chapter.id, price, walletTxId, createdAt: at },
    });
    await tx.authorEarning.create({
      data: {
        ...earning(price),
        authorId,
        source: "UNLOCK",
        walletTxId,
        unlockId: id,
        createdAt: at,
      },
    });
  });
}

async function tip(
  username: string,
  title: string,
  amount: number,
  at: Date,
  message?: string,
) {
  const { id: workId, authorId } = await db.work.findUniqueOrThrow({
    where: { id: work(title) },
  });
  const key = `tip:${randomUUID()}`;
  await spend(username, amount, key, at, async (tx, walletTxId, senderId) => {
    const { id } = await tx.tip.create({
      data: {
        senderId,
        authorId,
        workId,
        amount,
        message,
        walletTxId,
        createdAt: at,
      },
    });
    await tx.authorEarning.create({
      data: {
        ...earning(amount),
        authorId,
        source: "TIP",
        walletTxId,
        tipId: id,
        createdAt: at,
      },
    });
    await tx.notification.create({
      data: {
        userId: authorId,
        type: "TIP",
        key: `tip:${id}`,
        actorId: senderId,
        workId,
        tipId: id,
        createdAt: at,
      },
    });
  });
}

async function premium(username: string, startsAt: Date) {
  const { price, days } = PREMIUM_PLANS.MONTHLY;
  const endsAt = new Date(startsAt.getTime() + days * DAY);
  const key = `premium:${randomUUID()}`;
  await spend(
    username,
    price,
    key,
    startsAt,
    async (tx, walletTxId, userId) => {
      await tx.premiumPurchase.create({
        data: {
          userId,
          plan: "MONTHLY",
          price,
          days,
          startsAt,
          endsAt,
          walletTxId,
          createdAt: startsAt,
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { premiumUntil: endsAt },
      });
    },
  );
}

async function seedTokens(): Promise<void> {
  // Hareket listesi eklenme sırasıyla dizilir: eskiden yeniye yazılır.
  await buyTokens("elif_okur", "jeton-1200", ago(75));
  await tip("elif_okur", "Tuz Haritacısı", 300, ago(70), "Yazmaya devam!");
  await buyTokens("can_t", "jeton-350", ago(62));
  await tip("can_t", "Kül Defteri", 150, ago(58), "Komiser Aras'a selam.");
  await tip(
    "elif_okur",
    "Çatı Katı Kedileri",
    160,
    ago(44),
    "Kömür'e mama parası.",
  );
  await unlock("can_t", "Kül Defteri", 3, ago(38));
  await buyTokens("okur_bir", "jeton-1200", ago(35));
  await premium("okur_bir", ago(27));
  await unlock("okur_bir", "Tuz Haritacısı", 5, ago(21));
  await tip(
    "okur_bir",
    "Tuz Haritacısı",
    100,
    ago(18),
    "Sedef şehir bölümü için.",
  );
  await unlock("elif_okur", "Tuz Haritacısı", 5, ago(12));
  await unlock("elif_okur", "Kül Defteri", 3, ago(9));
  await premium("elif_okur", ago(6));
  await tip("okur_bir", "Neon Balıkçı", 50, ago(4));
  await unlock("elif_okur", "Kül Defteri", 4, ago(0.3));
  await tip("can_t", "Tuz Haritacısı", 50, ago(0.1), "Babasını buldu!");
  await buyTokens("okur_iki", "jeton-100", ago(1));

  const admin = user("yonetici");
  await db.payout.create({
    data: {
      authorId: user("deniz_yazar"),
      amount: 200,
      status: "PAID",
      reviewedById: admin,
      reviewedAt: ago(33),
      paidAt: ago(33),
      reference: "DEMO-HAVALE-001",
      createdAt: ago(36),
    },
  });
  await db.payout.create({
    data: {
      authorId: user("ada_cizer"),
      amount: 120,
      status: "REJECTED",
      reviewedById: admin,
      reviewedAt: ago(13),
      rejectReason: "Fatura bilgisi eksik, tamamlayıp yeniden iste.",
      createdAt: ago(15),
    },
  });
  await db.payout.create({
    data: { authorId: user("kerem_kalem"), amount: 120, createdAt: ago(2) },
  });
}

// ---------------------------------------------------------------- mağaza

const ADDRESS = {
  fullName: "Zeynep Okur",
  phone: "05320000000",
  city: "İstanbul",
  district: "Kadıköy",
  line: "Örnek Mahallesi, Demo Sokak No: 1 Daire: 2",
  postalCode: "34700",
};

const FLOW: OrderStatus[] = [
  "PENDING",
  "PAID",
  "PREPARING",
  "SHIPPED",
  "DELIVERED",
];

type OrderInput = {
  buyer: string;
  status: OrderStatus;
  days: number;
  items: [slug: string, variant: number, quantity: number][];
  couponCode?: string;
};

async function createOrder(input: OrderInput) {
  const { buyer, status, days } = input;
  const variants = await Promise.all(
    input.items.map(async ([slug, position, quantity]) => {
      const variant = await db.productVariant.findFirstOrThrow({
        where: { product: { slug }, position },
        include: { product: true },
      });
      return { variant, quantity };
    }),
  );
  const coupon = input.couponCode
    ? await db.coupon.findUniqueOrThrow({ where: { code: input.couponCode } })
    : undefined;
  const lines = variants.map(({ variant, quantity }) => ({
    unitPriceKurus: variant.priceKurus,
    quantity,
  }));
  const grams = variants.reduce(
    (sum, { variant, quantity }) => sum + variant.weightGrams * quantity,
    0,
  );
  const goods = orderAmounts(lines, 0, coupon);
  const amounts = orderAmounts(
    lines,
    shippingKurus(goods.totalKurus, grams),
    coupon,
  );
  const isRefunded = status === "REFUNDED";
  const reached = isRefunded ? 4 : FLOW.indexOf(status);
  const isPaid = reached >= 1;
  const paidKurus = amounts.totalKurus;
  const order = await db.order.create({
    data: {
      userId: user(buyer),
      status,
      ...amounts,
      couponId: coupon?.id,
      couponCode: coupon?.code,
      addressSnapshot: {
        ...ADDRESS,
        fullName:
          people.find(({ username }) => username === buyer)?.name ?? buyer,
      },
      contactEmail: emailOf(buyer),
      paymentProvider: "iyzico",
      termsAcceptedAt: ago(days),
      termsVersion: TERMS_VERSION,
      createdAt: ago(days),
      ...(status === "PENDING" && { expiresAt: later(3) }),
      ...(status === "CANCELLED" && { cancelledAt: ago(days - 0.1) }),
      ...(isPaid && {
        paidAt: ago(days - 0.01),
        paymentRef: `demo-${randomUUID().slice(0, 12)}`,
        paymentItems: [
          {
            itemId: "siparis",
            transactionId: `demo-${randomUUID()}`,
            paidKurus,
            refundedKurus: isRefunded ? paidKurus : 0,
          },
        ],
      }),
      ...(isRefunded && { refundedKurus: paidKurus, refundedAt: ago(1) }),
      items: {
        create: variants.map(({ variant, quantity }) => ({
          variantId: variant.id,
          productName: variant.product.name,
          variantName: variant.name,
          sku: variant.sku,
          unitPriceKurus: variant.priceKurus,
          quantity,
        })),
      },
    },
    include: { items: { include: { variant: true } } },
  });

  const manager = user("magazaci");
  const events: Prisma.OrderEventCreateManyInput[] = FLOW.slice(
    0,
    Math.max(reached, 0) + 1,
  ).map((to, index) => ({
    orderId: order.id,
    from: FLOW[index - 1] ?? null,
    to,
    actorId: index >= 2 ? manager : null,
    createdAt: ago(days - (index * Math.min(days, 4)) / 5),
  }));
  if (status === "CANCELLED") {
    events.push({
      orderId: order.id,
      from: "PENDING",
      to: "CANCELLED",
      note: "Ödeme süresi doldu",
      createdAt: ago(days - 0.1),
    });
  }
  if (isRefunded) {
    events.push({
      orderId: order.id,
      from: "DELIVERED",
      to: "REFUNDED",
      actorId: manager,
      createdAt: ago(1),
    });
  }
  await db.orderEvent.createMany({ data: events });
  if (reached >= 3) {
    const isDelivered = reached >= 4;
    await db.shipment.create({
      data: {
        orderId: order.id,
        carrier: "yurtici",
        trackingNo: `DEMO${String(order.number).padStart(8, "0")}`,
        status: isDelivered ? "DELIVERED" : "IN_TRANSIT",
        shippedAt: ago(days - 1.5),
        deliveredAt: isDelivered ? ago(days - 3) : null,
      },
    });
  }
  if (coupon) {
    await db.coupon.update({
      where: { id: coupon.id },
      data: { usedCount: { increment: 1 } },
    });
  }
  return order;
}

async function seedShop(): Promise<void> {
  const productIds = new Map<string, string>();
  for (const [index, sample] of products.entries()) {
    const linked = sample.work
      ? await db.work.findUniqueOrThrow({ where: { id: work(sample.work) } })
      : null;
    const { id } = await db.product.create({
      data: {
        slug: sample.slug,
        name: sample.name,
        description: sample.description,
        category: sample.category,
        workId: linked?.id,
        status: sample.draft ? "DRAFT" : "PUBLISHED",
        publishedAt: sample.draft ? null : ago(40 - index * 5),
        // Esere bağlı ürün, yazarın onayı kayıtlı olmadan satışa çıkamaz.
        ...(linked &&
          !sample.draft && {
            licensedById: linked.authorId,
            licensedAt: ago(45),
            licenseReference: "Demo verisi: yazarın yazılı onayı",
          }),
        variants: {
          create: sample.variants.map(
            ([name, priceKurus, stock, weightGrams], position) => ({
              sku: `DEMO-${index + 1}-${position + 1}`,
              name,
              priceKurus,
              stock,
              weightGrams,
              position,
            }),
          ),
        },
        images: {
          create: {
            key: await storeWebp(
              "products",
              await productPhoto(
                sample.shape,
                sample.scene,
                sample.label,
                sample.hue,
              ),
            ),
            ...PRODUCT_IMAGE_SIZE,
            alt: sample.name,
          },
        },
      },
    });
    productIds.set(sample.slug, id);
  }

  await db.coupon.createMany({
    data: [
      { code: "HOSGELDIN10", type: "PERCENT", value: 10, endsAt: later(60) },
      {
        code: "KARGO50",
        type: "FIXED",
        value: 5000,
        minSubtotalKurus: 20000,
        maxUses: 100,
        endsAt: later(30),
      },
      {
        code: "GECENYIL",
        type: "PERCENT",
        value: 25,
        startsAt: ago(60),
        endsAt: ago(20),
      },
    ],
  });
  for (const username of ["okur_bir", "okur_iki"]) {
    const name = people.find((person) => person.username === username)?.name;
    await db.address.create({
      data: {
        ...ADDRESS,
        fullName: name ?? ADDRESS.fullName,
        userId: user(username),
        label: "Ev",
        isDefault: true,
      },
    });
  }

  const delivered = await createOrder({
    buyer: "okur_bir",
    status: "DELIVERED",
    days: 24,
    items: [
      ["tuz-haritacisi-posteri", 0, 1],
      ["zindan-cikartma-seti", 0, 2],
    ],
    couponCode: "HOSGELDIN10",
  });
  const refunded = await createOrder({
    buyer: "elif_okur",
    status: "REFUNDED",
    days: 16,
    items: [["zindan-bez-canta", 0, 1]],
  });
  const returning = await createOrder({
    buyer: "okur_iki",
    status: "DELIVERED",
    days: 9,
    items: [["cati-kati-kedileri-ayrac", 0, 2]],
  });
  await createOrder({
    buyer: "can_t",
    status: "CANCELLED",
    days: 7,
    items: [["cati-kati-kedileri-posteri", 0, 1]],
  });
  await createOrder({
    buyer: "okur_bir",
    status: "SHIPPED",
    days: 3,
    items: [["tuz-haritacisi-kitap", 0, 1]],
  });
  await createOrder({
    buyer: "elif_okur",
    status: "PREPARING",
    days: 2,
    items: [["tuz-haritacisi-kitap", 0, 2]],
  });
  await createOrder({
    buyer: "okur_bir",
    status: "PAID",
    days: 0.4,
    items: [["cati-kati-kedileri-ayrac", 0, 1]],
  });
  await createOrder({
    buyer: "mina",
    status: "PENDING",
    days: 0.01,
    items: [["zindan-cikartma-seti", 0, 1]],
  });

  const manager = user("magazaci");
  await db.returnRequest.createMany({
    data: [
      {
        orderId: refunded.id,
        userId: refunded.userId,
        reason: "DAMAGED",
        details: "Çantanın dikişi açılmış geldi.",
        status: "REFUNDED",
        decidedById: manager,
        decidedAt: ago(1),
        createdAt: ago(10),
      },
      {
        orderId: returning.id,
        userId: returning.userId,
        reason: "WRONG_ITEM",
        details: "Setlerden birinde aynı ayraçtan iki tane çıktı.",
        createdAt: ago(1),
      },
    ],
  });

  const itemOf = (order: typeof delivered, slug: string) =>
    order.items.find(
      ({ variant }) => variant?.productId === productIds.get(slug),
    )?.id;
  await db.productReview.createMany({
    data: [
      {
        productId: find(productIds, "tuz-haritacisi-posteri"),
        userId: delivered.userId,
        orderItemId: itemOf(delivered, "tuz-haritacisi-posteri"),
        rating: 5,
        body: "Renkler ekrandakinden de sıcak. Rulo hâlinde sağlam geldi.",
      },
      {
        productId: find(productIds, "zindan-cikartma-seti"),
        userId: delivered.userId,
        orderItemId: itemOf(delivered, "zindan-cikartma-seti"),
        rating: 4,
        body: "Bilgisayarıma yapıştırdım, bir aydır duruyor.",
      },
      {
        productId: find(productIds, "cati-kati-kedileri-ayrac"),
        userId: returning.userId,
        orderItemId: itemOf(returning, "cati-kati-kedileri-ayrac"),
        rating: 4,
        body: "Çizimler çok tatlı, bir tanesi çift geldi.",
      },
    ],
  });
  for (const [username, slug] of [
    ["okur_bir", "zindan-bez-canta"],
    ["okur_iki", "tuz-haritacisi-kitap"],
    ["okur_iki", "cati-kati-kedileri-posteri"],
  ] as const) {
    await db.wishlist.create({
      data: { userId: user(username), productId: find(productIds, slug) },
    });
  }
  const bag = await db.productVariant.findMany({
    where: {
      position: 0,
      product: { slug: { in: ["zindan-bez-canta", "tuz-haritacisi-posteri"] } },
    },
  });
  await db.cart.create({
    data: {
      userId: user("okur_iki"),
      items: {
        create: bag.map(({ id, priceKurus }) => ({
          variantId: id,
          quantity: 1,
          seenPriceKurus: priceKurus,
        })),
      },
    },
  });
}

// ---------------------------------------------------------------- yönetim

type Target = Parameters<typeof findTarget>[0];
type Reason = Prisma.ReportCreateManyInput["reason"];

async function reportAs(
  reporter: string | null,
  target: Target,
  reason: Reason,
  priority: number,
  details: string,
) {
  const found = await findTarget(target, null);
  if (!found) throw new Error("Şikâyet hedefi yok.");
  await db.report.create({
    data: {
      reporterId: reporter && user(reporter),
      targetType: target.type,
      targetId: target.id,
      ownerId: found.ownerId,
      reason,
      priority,
      details,
      snapshot: found.snapshot,
      path: found.path,
    },
  });
}

async function seedModeration(): Promise<void> {
  const moderator = { id: user("moderator"), role: "MODERATOR" as const };
  const spam = user("reklam_hesabi");
  const spamComment = (title: string, body: string) =>
    db.comment.create({
      data: { workId: work(title), userId: spam, body, createdAt: ago(3) },
    });

  // Karara bağlanmış örnek: uyarı, sonra geçici susturma.
  const first = await spamComment(
    "Paslı Yörünge",
    "Takipçi satılır, profilime bak!",
  );
  await reportAs(
    "can_t",
    { type: "COMMENT", id: first.id },
    "SPAM",
    30,
    "Reklam.",
  );
  await decide(
    moderator,
    { type: "COMMENT", id: first.id },
    {
      kind: "WARN",
      note: "Yorumlarda reklam yasak. Tekrarında hesap susturulur.",
    },
  );
  const second = await spamComment(
    "Çatı Katı Kedileri",
    "Ucuz takipçi, hemen yaz!!!",
  );
  await reportAs(
    "mina",
    { type: "COMMENT", id: second.id },
    "SPAM",
    30,
    "Yine aynı hesap.",
  );
  await decide(
    moderator,
    { type: "COMMENT", id: second.id },
    {
      kind: "MUTE",
      days: 7,
      note: "Uyarıya rağmen reklam sürdü, 7 gün susturuldu.",
    },
  );
  await db.$transaction(async (tx) => {
    for (const { id } of [first, second]) {
      await setHidden(tx, { type: "COMMENT", id }, now);
    }
  });

  // Yazarın itiraz ettiği kaldırma kararı.
  const removed = await db.comment.create({
    data: {
      workId: work("Son Vapur 23.40"),
      userId: user("kerem_kalem"),
      body: "Bu kadar kötü bir son yazmak da yetenek ister.",
      createdAt: ago(6),
    },
  });
  await db.$transaction(async (tx) => {
    const target = { type: "COMMENT" as const, id: removed.id };
    await setHidden(tx, target, ago(5));
    const action = await tx.moderationAction.create({
      data: {
        moderatorId: moderator.id,
        kind: "REMOVE",
        targetType: target.type,
        targetId: target.id,
        userId: removed.userId,
        note: "Kişiyi hedef alan alaycı yorum.",
        createdAt: ago(5),
      },
    });
    await notifyDecision(tx, action.id, removed.userId);
    await tx.appeal.create({
      data: {
        actionId: action.id,
        userId: removed.userId,
        text: "Yorumum esere yönelikti, yazara değil. Yeniden bakılmasını istiyorum.",
        createdAt: ago(4),
      },
    });
  });

  // Açık kuyruk.
  const rude = await db.comment.create({
    data: {
      workId: work("Kül Defteri"),
      userId: user("can_t"),
      body: "Bunu beğenenler hiç kitap okumamış, yazık size.",
      createdAt: ago(1),
    },
  });
  const target = { type: "COMMENT" as const, id: rude.id };
  await reportAs(
    "elif_okur",
    target,
    "HARASSMENT",
    60,
    "Okurlara hakaret ediyor.",
  );
  await reportAs("okur_iki", target, "HARASSMENT", 60, "Katılıyorum.");
  await reportAs(
    "mina",
    { type: "WORK", id: work("Kül Defteri") },
    "VIOLENCE",
    40,
    "Yaş sınırı 16 yerine 18 olmalı mı?",
  );
  await reportAs(
    "okur_bir",
    { type: "USER", id: spam },
    "IMPERSONATION",
    50,
    "Resmî hesap gibi davranıyor.",
  );
  await reportAs(
    null,
    { type: "COMMENT", id: rude.id },
    "FILTER",
    15,
    "Yasaklı ifade süzgeci işaretledi.",
  );

  const claim = await submitClaim(
    {
      name: "Demo Hak Sahibi",
      email: "hak.sahibi@example.com",
      url: `${env.AUTH_URL}/eser/${slugify("Neon Balıkçı")}`,
      original: "“Işık Balıkları” adlı kendi çizgi öyküm (kurgusal örnek).",
      evidence:
        "Kapaktaki tekne ve balık düzeni, öykümün ilk sayfasıyla aynı. Taslak dosyalarımın tarihleri daha eski.",
    } as Parameters<typeof submitClaim>[0],
    null,
    "127.0.0.1",
  );
  if (claim.error) throw new Error(`Telif bildirimi: ${claim.error}`);
}

async function seedAdmin(): Promise<void> {
  const admin = user("yonetici");
  await saveSettings(admin, { firstChapterReview: true });
  await addTerm(admin, "takipçi satılır", "BLOCK");
  await addTerm(admin, "bedava jeton", "REVIEW");
  await db.announcement.createMany({
    data: [
      {
        text: "Kısa öykü haftası başladı: tek oturuşta okunan hikâyeler Keşfet'te.",
        href: "/kesfet",
        createdById: admin,
        createdAt: ago(1),
      },
      {
        text: "Gece bakımı tamamlandı.",
        createdById: admin,
        createdAt: ago(12),
        endedAt: ago(11),
      },
    ],
  });
  await db.promo.createMany({
    data: [
      {
        title: "Tuz Haritacısı artık kitap",
        body: "İlk dört bölüm, yazarın onayladığı özel baskıyla mağazada.",
        href: "/magaza/tuz-haritacisi-kitap",
        placement: "WORK_PAGE",
        createdById: admin,
      },
      {
        title: "Kömür ile Portakal kitabının arasında",
        body: "Üçlü ayraç seti mağazada.",
        href: "/magaza/cati-kati-kedileri-ayrac",
        placement: "CHAPTER_END",
        createdById: admin,
      },
    ],
  });
  await recordAudit(admin, "ROLE_CHANGED", "USER", user("editor"), {
    from: "READER",
    to: "EDITOR",
  });
}

/** Canlı gösterimde yüklenecek hazır dosyalar (demo/dosyalar). */
async function writeFiles(): Promise<void> {
  const folder = "demo/dosyalar";
  await mkdir(folder, { recursive: true });
  const { default: sharp } = await import("sharp");
  await writeFile(
    `${folder}/kapak.png`,
    await sharp(await cover("wind", "Canlı Demo", "Deniz Tuzcu"))
      .png()
      .toBuffer(),
  );
  for (const [index, say] of [
    "Bu sayfa az önce yüklendi!",
    "Ve işlendi.",
  ].entries()) {
    await writeFile(
      `${folder}/sayfa-${index + 1}.png`,
      await comicPage("cats", [{ say }, { caption: "Canlı demo" }], {
        ...COMIC.WEBTOON,
        first: index,
      }),
    );
  }
  await writeFile(
    `${folder}/bolum.txt`,
    [
      "Kapı üç kez çalındı. Dördüncüsünü beklemedim, açtım.",
      "Karşımda bir masa, bir sandalye ve adıma ayrılmış bir sessizlik vardı.",
      "“Otur,” dedi sessizlik. “Hikâyeni buradan dinleyeceğiz.”",
    ].join("\n\n"),
  );
}

try {
  await emptyDemo();
  step("Demo veritabanı boşaltıldı");
  await seedPeople();
  step(`${people.length} hesap`);
  await seedWorks();
  await processPages();
  step(`${works.length} eser, kapaklar ve çizgi sayfalar`);
  await seedCommunity();
  step("Yorum, puan, takip, liste, okuma geçmişi ve bildirimler");
  await seedTokens();
  step("Jeton, ücretli bölüm, bahşiş, premium ve yazar ödemeleri");
  await seedShop();
  step(`${products.length} ürün, kuponlar, siparişler ve iadeler`);
  await seedModeration();
  await seedAdmin();
  step("Moderasyon kuyrukları, duyuru, tanıtım ve ayarlar");
  await refreshAllListings(now);
  await writeFiles();
  step("Yüklenecek örnek dosyalar: demo/dosyalar");
} finally {
  await db.$disconnect();
  redis.disconnect();
}
