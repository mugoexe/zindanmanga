import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { resetDatabase } from "./reset";

// Faz 8 Blok E: ödeme talebi, yönetici kararı ve mutabakat.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { getPayoutBalance, requestPayout, reviewPayout, getReconciliation } =
  await import("@/server/payouts");
const { sendTip } = await import("@/server/tips");
const { buyPremium } = await import("@/server/premium");
const { creditTokens } = await import("@/server/wallet");
const { getEarningTotals } = await import("@/server/earnings");
const { earningRange } = await import("@/lib/earning-period");

type User = Awaited<ReturnType<typeof db.user.findUniqueOrThrow>>;
let author: User;
let reader: User;
let admin: User;
let workId: string;

const user = (username: string, data: Partial<User> = {}) =>
  db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      ...data,
    },
  });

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

/** Okur yazara bahşiş verir; yüzde 20 payla net = tutarın 0,8'i. */
async function earn(amount: number) {
  await fund(reader.id, amount);
  const result = await sendTip(reader, {
    workId,
    amount,
    message: null,
    requestId: randomUUID(),
  });
  expect(result.error).toBeNull();
}

const openPayout = () =>
  db.payout.findFirstOrThrow({ where: { authorId: author.id } });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  author = await user("yazar");
  reader = await user("okur");
  admin = await user("yonetici", { role: "ADMIN" });
  const now = new Date();
  ({ id: workId } = await db.work.create({
    data: {
      authorId: author.id,
      title: "Kara Kule",
      slug: `kara-kule-${randomUUID().slice(0, 8)}`,
      synopsis: "Özet",
      genreSlug: "dram",
      ageRating: "GENERAL",
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
    },
  }));
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("ödeme talebi", () => {
  it("bakiyeyi aşamaz, alt sınırın altında olamaz", async () => {
    await earn(250); // net 200
    expect((await requestPayout(author, { amount: 50 })).error?.code).toBe(
      "PAYOUT_TOO_SMALL",
    );
    expect((await requestPayout(author, { amount: 201 })).error?.code).toBe(
      "PAYOUT_TOO_MUCH",
    );
    expect((await requestPayout(author, { amount: 150 })).error).toBeNull();
    expect(await getPayoutBalance(author.id)).toEqual({
      net: 200,
      paid: 0,
      open: 150,
      available: 50,
    });
  });

  it("aynı anda tek açık talep olur", async () => {
    await earn(1000); // net 800
    const results = await Promise.all(
      Array.from({ length: 4 }, () => requestPayout(author, { amount: 100 })),
    );
    expect(results.filter((result) => result.error === null)).toHaveLength(1);
    expect(
      results.filter((result) => result.error?.code === "PAYOUT_OPEN"),
    ).toHaveLength(3);
    expect(await db.payout.count()).toBe(1);
  });

  it("onay, ödeme ve ret akışı; kararlar denetim kaydına düşer", async () => {
    await earn(500); // net 400
    await requestPayout(author, { amount: 300 });
    let payout = await openPayout();
    expect(
      (await reviewPayout(admin.id, { id: payout.id, action: "APPROVE" }))
        .error,
    ).toBeNull();
    // Onaylanmış talep yeniden onaylanamaz.
    expect(
      (await reviewPayout(admin.id, { id: payout.id, action: "APPROVE" })).error
        ?.code,
    ).toBe("PAYOUT_STATE");
    expect(
      (
        await reviewPayout(admin.id, {
          id: payout.id,
          action: "PAY",
          reference: "DEKONT-1",
        })
      ).error,
    ).toBeNull();
    payout = await openPayout();
    expect(payout).toMatchObject({
      status: "PAID",
      reference: "DEKONT-1",
      reviewedById: admin.id,
    });
    expect(await getPayoutBalance(author.id)).toMatchObject({
      paid: 300,
      open: 0,
      available: 100,
    });
    // Ödenmiş talep reddedilemez; veritabanı da değişikliği reddeder.
    expect(
      (
        await reviewPayout(admin.id, {
          id: payout.id,
          action: "REJECT",
          reason: "geç",
        })
      ).error?.code,
    ).toBe("PAYOUT_STATE");
    await expect(
      db.payout.update({ where: { id: payout.id }, data: { reference: "x" } }),
    ).rejects.toThrow();
    await expect(
      db.payout.delete({ where: { id: payout.id } }),
    ).rejects.toThrow();

    // Reddedilen talep bakiyeyi geri bırakır.
    await requestPayout(author, { amount: 100 });
    const second = await db.payout.findFirstOrThrow({
      where: { status: "PENDING" },
    });
    await reviewPayout(admin.id, {
      id: second.id,
      action: "REJECT",
      reason: "Ödeme bilgisi eksik",
    });
    expect((await getPayoutBalance(author.id)).available).toBe(100);
    const actions = await db.auditLog.findMany({
      where: { targetType: "PAYOUT" },
      orderBy: { id: "asc" },
      select: { action: true },
    });
    expect(actions.map((row) => row.action)).toEqual([
      "PAYOUT_APPROVED",
      "PAYOUT_PAID",
      "PAYOUT_REJECTED",
    ]);
  });

  it("eşzamanlı iki karardan yalnızca biri geçer; yönetici kendi talebini işleyemez", async () => {
    await earn(500);
    await requestPayout(author, { amount: 200 });
    const payout = await openPayout();
    const other = await user("yonetici2", { role: "ADMIN" });
    const results = await Promise.all([
      reviewPayout(admin.id, { id: payout.id, action: "PAY", reference: null }),
      reviewPayout(other.id, {
        id: payout.id,
        action: "REJECT",
        reason: "hayır",
      }),
    ]);
    expect(results.filter((result) => result.error === null)).toHaveLength(1);

    const adminAuthor = await db.user.update({
      where: { id: author.id },
      data: { role: "ADMIN" },
    });
    await earn(500);
    if ((await getPayoutBalance(author.id)).open === 0) {
      await requestPayout(adminAuthor, { amount: 100 });
    }
    const own = await db.payout.findFirstOrThrow({
      where: { authorId: author.id, status: { in: ["PENDING", "APPROVED"] } },
    });
    expect(
      (await reviewPayout(author.id, { id: own.id, action: "APPROVE" })).error
        ?.code,
    ).toBe("FORBIDDEN");
  });
});

describe("dönem ve mutabakat", () => {
  it("dönem filtresi yalnızca o aydaki kazancı sayar", async () => {
    await earn(100);
    const earning = await db.authorEarning.findFirstOrThrow();
    const thisMonth = earningRange("bu-ay", earning.createdAt);
    const lastMonth = earningRange("gecen-ay", earning.createdAt);
    expect((await getEarningTotals(author.id, thisMonth)).net).toBe(80);
    expect((await getEarningTotals(author.id, lastMonth)).net).toBe(0);
  });

  it("defter tutuyor; elle bozulan bakiye yakalanır", async () => {
    await earn(500);
    await fund(reader.id, 150);
    await buyPremium(reader, {
      plan: "MONTHLY",
      price: 150,
      requestId: randomUUID(),
    });
    await requestPayout(author, { amount: 100 });
    const report = await getReconciliation();
    expect(report).toMatchObject({
      adjusted: 650,
      spent: 650,
      balances: 0,
      earningsGross: 500,
      premium: 150,
      platformRevenue: 100 + 150,
      authorShare: 400,
      open: 100,
      owed: 300,
      checks: { walletsMatch: true, spendMatches: true },
    });

    // Hareket yazmadan bakiye değiştirmek mutabakatta görünür.
    await db.wallet.update({
      where: { userId: reader.id },
      data: { balance: { increment: 5 } },
    });
    const broken = await getReconciliation();
    expect(broken.checks.walletsMatch).toBe(false);
    expect(broken.mismatchedWallets).toBe(1);
  });
});
