import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/account/delete/route";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { hashPassword } from "@/lib/security/password";
import { getPublicProfile } from "@/server/profile";
import { resetDatabase } from "./reset";

const PASSWORD = "uzun-bir-sifre";
const current = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => current.user }));
const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidateTag }));

async function createUser(username: string, password: string | null) {
  const user = await db.user.create({
    data: { name: "A", email: `${username}@example.com`, username },
  });
  await db.account.create({
    data: {
      userId: user.id,
      providerId: password ? "credential" : "google",
      accountId: user.id,
      password: password && (await hashPassword(password)),
    },
  });
  await db.session.create({
    data: {
      userId: user.id,
      token: username,
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  return user;
}

async function post(
  body: string,
  origin: string | null = "http://localhost:3000",
) {
  const response = await POST(
    new Request("http://localhost:3000/api/account/delete", {
      method: "POST",
      headers: {
        "content-length": String(Buffer.byteLength(body)),
        ...(origin && { origin }),
      },
      body,
    }),
  );
  const json = (await response.json()) as {
    error: { code: string; fields?: object } | null;
  };
  return { status: response.status, ...json };
}

const json = JSON.stringify({ password: PASSWORD });
const openAccounts = () => db.user.count({ where: { deletedAt: null } });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  current.user = null;
});

afterAll(async () => {
  await redis.quit();
  await db.$disconnect();
});

describe("userRoute", () => {
  it("girişsiz isteği ve başka siteden geleni reddeder", async () => {
    expect((await post(json)).status).toBe(401);
    current.user = await createUser("kule_1", PASSWORD);
    expect((await post(json, "https://kotu.example")).status).toBe(403);
    expect((await post(json, null)).status).toBe(403);
    expect(await openAccounts()).toBe(1);
  });

  it("hatalı, fazla alanlı ve büyük gövdeyi reddeder", async () => {
    const user = (current.user = await createUser("kule_1", PASSWORD));
    const missing = await post("{}");
    expect(missing.status).toBe(400);
    expect(missing.error?.fields).toHaveProperty("password");
    expect((await post("bozuk{")).status).toBe(400);
    const extra = JSON.stringify({ password: PASSWORD, userId: user.id });
    expect((await post(extra)).status).toBe(400);
    expect((await post(`"${"a".repeat(100_001)}"`)).status).toBe(413);
    expect(await openAccounts()).toBe(1);
  });
});

describe("hesap kapatma", () => {
  it("yanlış şifrede kapatmaz, deneme sayısını sınırlar", async () => {
    current.user = await createUser("kule_1", PASSWORD);
    const wrong = JSON.stringify({ password: "yanlis" });
    for (let i = 0; i < 5; i++) {
      expect((await post(wrong)).error?.code).toBe("INVALID_PASSWORD");
    }
    expect((await post(json)).status).toBe(429);
    expect(await openAccounts()).toBe(1);
  });

  it("şifresi olmayan hesaptan önce şifre ister", async () => {
    current.user = await createUser("kule_1", null);
    expect((await post(json)).error?.code).toBe("PASSWORD_NOT_SET");
  });

  it("yalnızca kendi hesabını kapatır, oturumları sonlandırır", async () => {
    current.user = await createUser("kule_1", PASSWORD);
    await createUser("kule_2", PASSWORD);
    expect((await post(json)).status).toBe(200);

    // Eserlerinin önbellekteki sayfaları da hemen kaybolur.
    expect(revalidateTag).toHaveBeenCalledWith(`author:${current.user.id}`, {
      expire: 0,
    });

    expect(await getPublicProfile("kule_1")).toBeNull();
    expect(await getPublicProfile("kule_2")).not.toBeNull();
    const sessions = await db.session.findMany();
    expect(sessions.map(({ token }) => token)).toEqual(["kule_2"]);
    // Veri silinmez, yalnızca kapanır.
    expect(await db.user.count()).toBe(2);
  });
});
