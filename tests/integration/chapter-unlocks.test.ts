import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { setChapterLock } from "@/server/chapters";
import { resetDatabase } from "./reset";

// Faz 8 Blok B: kilitli ve erken erişim bölümler, jetonla açma.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { canReadLocked, unlockChapter, unlockKey } =
  await import("@/server/chapter-unlocks");
const { creditTokens, getBalance } = await import("@/server/wallet");
const { exportUserData } = await import("@/server/data-export");

const DAY = 24 * 60 * 60 * 1000;
type User = Awaited<ReturnType<typeof db.user.findUniqueOrThrow>>;
let author: User;
let reader: User;

async function user(username: string, data: Partial<User> = {}) {
  return db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      ...data,
    },
  });
}

async function lockedChapter(
  lock: { unlockAt: Date | null; unlockPrice: number | null },
  ageRating: AgeRating = "GENERAL",
) {
  const now = new Date();
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug: `kara-kule-${Math.random().toString(36).slice(2, 8)}`,
      synopsis: "Özet",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: {
          number: 1,
          title: "Kapı",
          status: "PUBLISHED",
          publishedAt: now,
          ...lock,
        },
      },
    },
    include: { chapters: true },
  });
  return work.chapters[0]!.id;
}

async function fund(userId: string, amount: number) {
  await db.$transaction((tx) =>
    creditTokens(tx, {
      userId,
      amount,
      kind: "ADJUSTMENT",
      key: `test:${userId}:${amount}`,
    }),
  );
}

beforeEach(async () => {
  await resetDatabase();
  author = await user("yazar");
  reader = await user("okur");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
});

describe("jetonla bölüm açma", () => {
  it("erken erişim: jeton düşer, erişim kalıcıdır, ikinci açma ücret almaz", async () => {
    const chapterId = await lockedChapter({
      unlockAt: new Date(Date.now() + DAY),
      unlockPrice: 30,
    });
    await fund(reader.id, 100);
    expect(await canReadLocked(reader, chapterId, author.id)).toBe(false);

    expect(
      (await unlockChapter(reader, { chapterId, price: 30 })).error,
    ).toBeNull();
    expect(await getBalance(reader.id)).toBe(70);
    expect(await canReadLocked(reader, chapterId, author.id)).toBe(true);
    const tx = await db.walletTx.findUniqueOrThrow({
      where: { key: unlockKey(chapterId, reader.id) },
      include: { unlock: true },
    });
    expect(tx).toMatchObject({ kind: "SPEND", amount: -30, balanceAfter: 70 });
    expect(tx.unlock).toMatchObject({ chapterId, price: 30 });

    expect(
      (await unlockChapter(reader, { chapterId, price: 30 })).error,
    ).toBeNull();
    expect(await getBalance(reader.id)).toBe(70);

    // Yazar fiyatı değiştirse ya da kilidi kalıcı yapsa da erişim sürer.
    await setChapterLock(author.id, chapterId, {
      unlockAt: null,
      unlockPrice: 200,
    });
    expect(await canReadLocked(reader, chapterId, author.id)).toBe(true);
  });

  it("aynı anda gelen açma istekleri tek ücret alır", async () => {
    const chapterId = await lockedChapter({ unlockAt: null, unlockPrice: 40 });
    await fund(reader.id, 100);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        unlockChapter(reader, { chapterId, price: 40 }),
      ),
    );
    expect(results.every((result) => result.error === null)).toBe(true);
    expect(await getBalance(reader.id)).toBe(60);
    expect(await db.chapterUnlock.count()).toBe(1);
    expect(await db.walletTx.count({ where: { kind: "SPEND" } })).toBe(1);
  });

  it("bakiye yetmezse hiçbir şey değişmez", async () => {
    const chapterId = await lockedChapter({ unlockAt: null, unlockPrice: 50 });
    await fund(reader.id, 49);
    expect(
      (await unlockChapter(reader, { chapterId, price: 50 })).error,
    ).toMatchObject({ status: 402, code: "INSUFFICIENT_TOKENS" });
    expect(await getBalance(reader.id)).toBe(49);
    expect(await db.chapterUnlock.count()).toBe(0);
    // Cüzdanı hiç olmayan okur da.
    const empty = await user("bos");
    expect(
      (await unlockChapter(empty, { chapterId, price: 50 })).error?.code,
    ).toBe("INSUFFICIENT_TOKENS");
  });

  it("fiyat arada değiştiyse ücret alınmaz; ekrandaki fiyattan ucuza açılmaz", async () => {
    const chapterId = await lockedChapter({ unlockAt: null, unlockPrice: 20 });
    await fund(reader.id, 100);
    await setChapterLock(author.id, chapterId, {
      unlockAt: null,
      unlockPrice: 60,
    });
    expect(
      (await unlockChapter(reader, { chapterId, price: 20 })).error?.code,
    ).toBe("UNLOCK_PRICE_CHANGED");
    expect(await getBalance(reader.id)).toBe(100);
    expect(
      (await unlockChapter(reader, { chapterId, price: 60 })).error,
    ).toBeNull();
    expect(await getBalance(reader.id)).toBe(40);
  });

  it("fiyatsız zamanlı kilit jetonla açılmaz; tarih geçince herkese açık, ücret yok", async () => {
    const waiting = await lockedChapter({
      unlockAt: new Date(Date.now() + DAY),
      unlockPrice: null,
    });
    await fund(reader.id, 100);
    expect(
      (await unlockChapter(reader, { chapterId: waiting, price: 10 })).error
        ?.code,
    ).toBe("CHAPTER_NOT_FOR_SALE");

    const early = await lockedChapter({
      unlockAt: new Date(Date.now() + DAY),
      unlockPrice: 10,
    });
    // Açılış anından sonra: istek ücretsiz başarı, jeton düşmez.
    expect(
      (
        await unlockChapter(
          reader,
          { chapterId: early, price: 10 },
          Date.now() + 2 * DAY,
        )
      ).error,
    ).toBeNull();
    expect(await getBalance(reader.id)).toBe(100);
  });

  it("yazar ve moderatör ücretsiz okur; yazar kendi bölümüne ödemez", async () => {
    const chapterId = await lockedChapter({ unlockAt: null, unlockPrice: 30 });
    expect(await canReadLocked(author, chapterId, author.id)).toBe(true);
    expect(await canReadLocked(null, chapterId, author.id)).toBe(false);
    const moderator = await user("moderator", {
      role: "MODERATOR",
      twoFactorEnabled: true,
    });
    expect(await canReadLocked(moderator, chapterId, author.id)).toBe(true);
    // İki aşamalı girişi kapalı ekip üyesi okur gibi davranır.
    const plain = await user("editor", { role: "EDITOR" });
    expect(await canReadLocked(plain, chapterId, author.id)).toBe(false);

    expect(
      (await unlockChapter(author, { chapterId, price: 30 })).error,
    ).toBeNull();
    expect(await db.walletTx.count()).toBe(0);
  });

  it("görünmeyen bölüm ve yaşı onaysız hesapta +18 bölüm açılmaz", async () => {
    await fund(reader.id, 100);
    const adult = await lockedChapter(
      { unlockAt: null, unlockPrice: 10 },
      "AGE_18",
    );
    expect(
      (await unlockChapter(reader, { chapterId: adult, price: 10 })).error
        ?.code,
    ).toBe("NOT_FOUND");
    const hidden = await lockedChapter({ unlockAt: null, unlockPrice: 10 });
    await db.chapter.update({
      where: { id: hidden },
      data: { hiddenAt: new Date() },
    });
    expect(
      (await unlockChapter(reader, { chapterId: hidden, price: 10 })).error
        ?.code,
    ).toBe("NOT_FOUND");
    expect(await getBalance(reader.id)).toBe(100);

    const grown = await user("yetiskin", { adultConfirmedAt: new Date() });
    await fund(grown.id, 10);
    expect(
      (await unlockChapter(grown, { chapterId: adult, price: 10 })).error,
    ).toBeNull();
  });

  it("yalnızca yazar fiyat koyar; fiyat 1 ile 500 arasıdır", async () => {
    const chapterId = await lockedChapter({
      unlockAt: null,
      unlockPrice: null,
    });
    expect(
      (
        await setChapterLock(reader.id, chapterId, {
          unlockAt: null,
          unlockPrice: 5,
        })
      ).error?.code,
    ).toBe("NOT_FOUND");
    await expect(
      db.chapter.update({
        where: { id: chapterId },
        data: { unlockPrice: 501 },
      }),
    ).rejects.toThrow();
    expect(
      (await db.chapter.findUniqueOrThrow({ where: { id: chapterId } }))
        .unlockPrice,
    ).toBeNull();
  });

  it("yazar hesabını silse de okurun cüzdan hareketi kalır; dışa aktarımda açılan bölüm var", async () => {
    const chapterId = await lockedChapter({ unlockAt: null, unlockPrice: 15 });
    await fund(reader.id, 15);
    await unlockChapter(reader, { chapterId, price: 15 });
    const data = await exportUserData(reader.id);
    expect(data.chapterUnlocks).toEqual([
      expect.objectContaining({
        price: 15,
        chapter: expect.objectContaining({ number: 1 }),
      }),
    ]);
    await db.work.deleteMany({ where: { authorId: author.id } });
    expect(await db.chapterUnlock.count()).toBe(0);
    expect(await db.walletTx.count({ where: { userId: reader.id } })).toBe(2);
    expect(await getBalance(reader.id)).toBe(0);
  });
});
