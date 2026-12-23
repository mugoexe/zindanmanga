import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { resetDatabase } from "./reset";

// Faz 8 Blok D: jetonla premium üyelik, süre ekleme ve hatırlatma.

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const { buyPremium, remindPremiumEnding } = await import("@/server/premium");
const { creditTokens, getBalance } = await import("@/server/wallet");
const { listNotifications } = await import("@/server/notifications");
const { PREMIUM_PLANS } = await import("@/lib/premium");

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-24T12:00:00Z");
type User = Awaited<ReturnType<typeof db.user.findUniqueOrThrow>>;
let reader: User;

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

const buy = (plan: "MONTHLY" | "YEARLY", requestId = randomUUID(), at = now) =>
  buyPremium(reader, { plan, price: PREMIUM_PLANS[plan].price, requestId }, at);

const until = async () =>
  (await db.user.findUniqueOrThrow({ where: { id: reader.id } })).premiumUntil;

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  reader = await db.user.create({
    data: { name: "okur", email: "okur@example.com", username: "okur" },
  });
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("premium üyelik", () => {
  it("jetonla alınır, süre bitişin üstüne eklenir", async () => {
    await fund(reader.id, 2000);
    expect((await buy("MONTHLY")).error).toBeNull();
    expect(await until()).toEqual(new Date(now.getTime() + 30 * DAY));
    // Süre bitmeden yenileme: yeni süre eski bitişten başlar.
    expect(
      (await buy("YEARLY", randomUUID(), new Date(now.getTime() + DAY))).error,
    ).toBeNull();
    expect(await until()).toEqual(new Date(now.getTime() + 395 * DAY));
    expect(await getBalance(reader.id)).toBe(2000 - 150 - 1500);
    const rows = await db.premiumPurchase.findMany({ orderBy: { id: "asc" } });
    expect(rows.map((row) => [row.plan, row.days, row.price])).toEqual([
      ["MONTHLY", 30, 150],
      ["YEARLY", 365, 1500],
    ]);
    expect(rows[1]!.startsAt).toEqual(rows[0]!.endsAt);
  });

  it("bitmiş üyelikte süre bugünden başlar", async () => {
    await fund(reader.id, 500);
    await buy("MONTHLY");
    const later = new Date(now.getTime() + 40 * DAY);
    await buy("MONTHLY", randomUUID(), later);
    expect(await until()).toEqual(new Date(later.getTime() + 30 * DAY));
  });

  it("aynı istek bir kez ücretlenir; eşzamanlı alımlar süreyi kaybetmez", async () => {
    await fund(reader.id, 1000);
    const requestId = randomUUID();
    await Promise.all(
      Array.from({ length: 3 }, () => buy("MONTHLY", requestId)),
    );
    expect(await getBalance(reader.id)).toBe(850);
    expect(await db.premiumPurchase.count()).toBe(1);

    await Promise.all(Array.from({ length: 3 }, () => buy("MONTHLY")));
    expect(await getBalance(reader.id)).toBe(400);
    // 4 ay art arda: hiçbir alım ötekinin süresini ezmez.
    expect(await until()).toEqual(new Date(now.getTime() + 120 * DAY));
  });

  it("yetersiz bakiye, değişen fiyat ve süre sınırı ücret almaz", async () => {
    await fund(reader.id, 100);
    expect((await buy("MONTHLY")).error?.code).toBe("INSUFFICIENT_TOKENS");
    expect(
      (
        await buyPremium(reader, {
          plan: "MONTHLY",
          price: 1,
          requestId: randomUUID(),
        })
      ).error?.code,
    ).toBe("PREMIUM_PRICE_CHANGED");

    await fund(reader.id, 10_000);
    for (let i = 0; i < 3; i += 1) await buy("YEARLY");
    expect((await buy("YEARLY")).error?.code).toBe("PREMIUM_LIMIT");
    expect(await db.premiumPurchase.count()).toBe(3);
    expect(await getBalance(reader.id)).toBe(10_100 - 4500);
  });

  it("kayıt değiştirilemez; bitişe az kalınca bir kez hatırlatılır", async () => {
    await fund(reader.id, 500);
    await buy("MONTHLY");
    const row = await db.premiumPurchase.findFirstOrThrow();
    await expect(
      db.premiumPurchase.update({ where: { id: row.id }, data: { days: 300 } }),
    ).rejects.toThrow();
    await expect(
      db.premiumPurchase.delete({ where: { id: row.id } }),
    ).rejects.toThrow();

    expect(await remindPremiumEnding(now)).toBe(0);
    const near = new Date(now.getTime() + 28 * DAY);
    expect(await remindPremiumEnding(near)).toBe(1);
    expect(await remindPremiumEnding(near)).toBe(0);
    const notes = await listNotifications(reader);
    expect(notes.items).toHaveLength(1);
    expect(notes.items[0]?.href).toBe("/hesap/premium");
    expect(notes.items[0]?.text).toMatch(/Premium üyeliğin .* bitiyor/);

    // Yenileyince yeni bitiş için yeniden hatırlatılır.
    await buy("MONTHLY", randomUUID(), near);
    expect(await remindPremiumEnding(new Date(now.getTime() + 58 * DAY))).toBe(
      1,
    );
  });
});
