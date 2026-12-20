import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  accountKey,
  consumeRateLimit,
  consumeRateLimitOnce,
  resetRateLimit,
} from "@/lib/security/rate-limit";
import { closeAccount } from "@/server/account";
import { setCommentLike } from "@/server/comments";
import { follow } from "@/server/follows";
import { addToLibrary } from "@/server/library";
import { appeal, report } from "@/server/moderation";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
  refresh: vi.fn(),
}));
const current = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => current.user }));

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("sayaç", () => {
  it("sınıra dek izin verir, sonra bekleme süresini söyler", async () => {
    const rule = { window: 60, max: 3 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit("a", rule));
    expect(results.map(({ allowed }) => allowed)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(results[3]?.retryAfter).toBeGreaterThan(55);
    // Anahtarlar birbirini etkilemez.
    expect((await consumeRateLimit("b", rule)).allowed).toBe(true);
    await resetRateLimit("a");
    expect((await consumeRateLimit("a", rule)).allowed).toBe(true);
  });

  it("süre dolunca sıfırlanır, denemeler süreyi uzatmaz", async () => {
    const rule = { window: 1, max: 1 };
    await consumeRateLimit("c", rule);
    expect((await consumeRateLimit("c", rule)).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await consumeRateLimit("c", rule)).allowed).toBe(true);
  });

  it("aynı anda gelen denemeleri doğru sayar", async () => {
    const rule = { window: 60, max: 10 };
    const results = await Promise.all(
      Array.from({ length: 30 }, () => consumeRateLimit("d", rule)),
    );
    expect(results.filter(({ allowed }) => allowed)).toHaveLength(10);
  });

  it("aynı iş birkaç saniye içinde bir kez sayılır", async () => {
    const rule = { window: 60, max: 2 };
    const once = (work: string) => consumeRateLimitOnce("e", work, rule);
    expect((await once("a")).allowed).toBe(true);
    expect((await once("a")).allowed).toBe(true);
    expect((await once("b")).allowed).toBe(true);
    expect((await once("c")).allowed).toBe(false);
    // Sınırdayken aynı işin ikinci geçişi de reddedilir.
    expect((await once("c")).allowed).toBe(false);
  });

  it("e-posta adresini Redis'e açık yazmaz", async () => {
    const key = accountKey("giris", " Deniz@Example.com ");
    expect(key).toBe(accountKey("giris", "deniz@example.com"));
    expect(key).not.toContain("example");
  });
});

describe("sınırı olan işlemler", () => {
  /** Sayacı doldurur: bir sonraki deneme 429 dönmeli. */
  const fill = (key: string, max: number) =>
    redis.set(`rl:${key}`, max, "EX", 60);

  it.each([
    [
      "follow",
      30,
      (u: User) => follow(u, { kind: "author", id: randomUUID() }),
    ],
    ["library", 60, (u: User) => addToLibrary(u, randomUUID())],
    ["comment-like", 60, (u: User) => setCommentLike(u, randomUUID(), true)],
    [
      "report",
      20,
      (u: User) =>
        report(
          u,
          { type: "WORK", id: randomUUID() },
          { reason: "SPAM", details: "" },
        ),
    ],
    ["appeal", 10, (u: User) => appeal(u.id, randomUUID(), "Yanlış karar.")],
    ["close-account", 5, (u: User) => closeAccount(u.id, "sifre")],
  ] as const)("%s sınırı aşılınca 429 döner", async (name, max, run) => {
    const user = await createUser();
    await fill(`${name}:${user.id}`, max);
    expect((await run(user)).error?.status).toBe(429);
  });

  it("veri indirme günde 5 kez", async () => {
    const { GET } = await import("@/app/api/account/export/route");
    current.user = await createUser();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await GET()).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    current.user = null;
    expect((await GET()).status).toBe(401);
  });
});

type User = Awaited<ReturnType<typeof createUser>>;

function createUser() {
  const username = `u_${randomUUID().slice(0, 8)}`;
  return db.user.create({
    data: { name: "Deniz", email: `${username}@example.com`, username },
  });
}
