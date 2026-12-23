import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { resetDatabase } from "./reset";

// Faz 8 Blok C: bahşiş, yazar kazancı ve platform payı.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { sendTip } = await import("@/server/tips");
const { unlockChapter } = await import("@/server/chapter-unlocks");
const { creditTokens, getBalance } = await import("@/server/wallet");
const { getEarningTotals, listEarnings } = await import("@/server/earnings");
const { saveSettings } = await import("@/server/settings");
const { addTerm, forgetTerms } = await import("@/server/content-filter");
const { listNotifications } = await import("@/server/notifications");
const { splitEarning } = await import("@/lib/tips");

type User = Awaited<ReturnType<typeof db.user.findUniqueOrThrow>>;
let author: User;
let reader: User;
let admin: User;

const user = (username: string, data: Partial<User> = {}) =>
  db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      ...data,
    },
  });

async function work(ageRating: AgeRating = "GENERAL") {
  const now = new Date();
  return db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug: `kara-kule-${randomUUID().slice(0, 8)}`,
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
          unlockPrice: 25,
        },
      },
    },
    include: { chapters: true },
  });
}

async function fund(userId: string, amount: number) {
  await db.$transaction((tx) =>
    creditTokens(tx, {
      userId,
      amount,
      kind: "ADJUSTMENT",
      key: `test:${randomUUID()}`,
    }),
  );
}

const tip = (
  sender: User,
  workId: string,
  amount: number,
  message: string | null = null,
  requestId = randomUUID(),
) => sendTip(sender, { workId, amount, message, requestId });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  forgetTerms();
  author = await user("yazar");
  reader = await user("okur");
  admin = await user("yonetici", { role: "ADMIN" });
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("bahşiş", () => {
  it("jeton düşer, yazar kazancı payla yazılır, yazara bildirim gider", async () => {
    const { id } = await work();
    await fund(reader.id, 100);
    expect((await tip(reader, id, 50, "  Harika bölüm!  ")).error).toBeNull();

    expect(await getBalance(reader.id)).toBe(50);
    const saved = await db.tip.findFirstOrThrow({ include: { earning: true } });
    expect(saved).toMatchObject({
      senderId: reader.id,
      authorId: author.id,
      amount: 50,
      message: "Harika bölüm!",
    });
    // Varsayılan pay yüzde 20.
    expect(saved.earning).toMatchObject({
      source: "TIP",
      gross: 50,
      feePercent: 20,
      fee: 10,
      net: 40,
    });
    const notes = await listNotifications(author);
    expect(notes.items).toHaveLength(1);
    expect(notes.items[0]).toMatchObject({
      href: "/studyo/kazanc",
      text: "okur, Kara Kule için 50 jeton bahşiş gönderdi",
    });
  });

  it("aynı istek iki kez gelirse ücret bir kez alınır", async () => {
    const { id } = await work();
    await fund(reader.id, 100);
    const requestId = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => tip(reader, id, 30, null, requestId)),
    );
    expect(results.every((result) => result.error === null)).toBe(true);
    expect(await getBalance(reader.id)).toBe(70);
    expect(await db.tip.count()).toBe(1);
    expect(await db.authorEarning.count()).toBe(1);
  });

  it("aynı anda farklı bahşişler bakiyeyi eksiye düşürmez", async () => {
    const { id } = await work();
    await fund(reader.id, 100);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => tip(reader, id, 30)),
    );
    expect(results.filter((result) => result.error === null)).toHaveLength(3);
    expect(
      results.filter((result) => result.error?.code === "INSUFFICIENT_TOKENS"),
    ).toHaveLength(2);
    expect(await getBalance(reader.id)).toBe(10);
    expect((await getEarningTotals(author.id)).gross).toBe(90);
  });

  it("kendine, görünmeyen esere ve yaşı onaysız hesapla +18 esere bahşiş yok", async () => {
    const own = await work();
    await fund(author.id, 100);
    expect((await tip(author, own.id, 10)).error?.code).toBe("TIP_SELF");

    await fund(reader.id, 100);
    const adult = await work("AGE_18");
    expect((await tip(reader, adult.id, 10)).error?.code).toBe("NOT_FOUND");
    const hidden = await work();
    await db.work.update({
      where: { id: hidden.id },
      data: { hiddenAt: new Date() },
    });
    expect((await tip(reader, hidden.id, 10)).error?.code).toBe("NOT_FOUND");
    expect(await getBalance(reader.id)).toBe(100);
    expect(await getBalance(author.id)).toBe(100);
    expect(await db.tip.count()).toBe(0);
  });

  it("yasaklı ifadeli mesaj reddedilir; susturulan okur mesaj yazamaz ama bahşiş gönderebilir", async () => {
    const { id } = await work();
    await fund(reader.id, 100);
    await addTerm(admin.id, "Dolandırıcı", "BLOCK");
    expect(
      (await tip(reader, id, 10, "sen bir dolandırıcısın")).error?.code,
    ).toBe("BLOCKED_TERMS");
    expect(await getBalance(reader.id)).toBe(100);

    const muted = await db.user.update({
      where: { id: reader.id },
      data: { mutedUntil: new Date(Date.now() + 60_000) },
    });
    expect((await tip(muted, id, 10, "selam")).error?.code).toBe("MUTED");
    expect((await tip(muted, id, 10)).error).toBeNull();
    expect(await getBalance(reader.id)).toBe(90);
  });
});

describe("yazar kazancı ve platform payı", () => {
  it("pay aşağı yuvarlanır, kesinti ve net brütü tam böler", () => {
    expect(splitEarning(7, 15)).toEqual({ fee: 1, net: 6 });
    expect(splitEarning(1, 20)).toEqual({ fee: 0, net: 1 });
    expect(splitEarning(100, 0)).toEqual({ fee: 0, net: 100 });
    expect(splitEarning(33, 50)).toEqual({ fee: 16, net: 17 });
  });

  it("bölüm açma da kazanç yazar; pay değişince eski kayıt aynı kalır", async () => {
    const { id, chapters } = await work();
    await fund(reader.id, 200);
    await unlockChapter(reader, { chapterId: chapters[0]!.id, price: 25 });
    await saveSettings(admin.id, { platformFeePercent: 10 });
    await tip(reader, id, 40);

    const rows = await db.authorEarning.findMany({ orderBy: { id: "asc" } });
    expect(
      rows.map(({ source, gross, feePercent, fee, net }) => ({
        source,
        gross,
        feePercent,
        fee,
        net,
      })),
    ).toEqual([
      { source: "UNLOCK", gross: 25, feePercent: 20, fee: 5, net: 20 },
      { source: "TIP", gross: 40, feePercent: 10, fee: 4, net: 36 },
    ]);
    expect(await getEarningTotals(author.id)).toEqual({
      gross: 65,
      fee: 9,
      net: 56,
      count: 2,
      unlock: 20,
      tip: 36,
    });
    // Mutabakat: okurların yazara harcadığı jeton = kazançların brütü.
    const spent = await db.walletTx.aggregate({
      where: { kind: "SPEND" },
      _sum: { amount: true },
    });
    expect(-(spent._sum.amount ?? 0)).toBe(65);
    // Ayar değişikliği denetim kaydına düşer.
    expect(
      await db.auditLog.count({ where: { action: "SETTING_CHANGED" } }),
    ).toBe(1);
  });

  it("kazanç kaydı değiştirilemez ve silinemez; yazar hesabını silse de kalır", async () => {
    const { chapters } = await work();
    await fund(reader.id, 100);
    await unlockChapter(reader, { chapterId: chapters[0]!.id, price: 25 });
    const earning = await db.authorEarning.findFirstOrThrow();
    await expect(
      db.authorEarning.update({
        where: { id: earning.id },
        data: { net: 999 },
      }),
    ).rejects.toThrow();
    await expect(
      db.authorEarning.delete({ where: { id: earning.id } }),
    ).rejects.toThrow();

    await db.work.deleteMany({ where: { authorId: author.id } });
    expect(
      await db.authorEarning.findUniqueOrThrow({ where: { id: earning.id } }),
    ).toMatchObject({ unlockId: null, gross: 25, net: 20 });
  });

  it("yazar yalnızca kendi kazancını görür; hareketler sayfalanır", async () => {
    const { id } = await work();
    await fund(reader.id, 100);
    for (let i = 1; i <= 22; i += 1) await tip(reader, id, 1);
    const first = await listEarnings(author.id);
    expect(first.items).toHaveLength(20);
    const second = await listEarnings(author.id, first.next!);
    expect(second.items).toHaveLength(2);
    expect(second.next).toBeNull();

    const stranger = await user("yabanci");
    expect((await listEarnings(stranger.id)).items).toHaveLength(0);
    expect((await listEarnings(stranger.id, first.next!)).items).toHaveLength(
      0,
    );
    expect((await getEarningTotals(stranger.id)).gross).toBe(0);
  });
});
