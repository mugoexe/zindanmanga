import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { SIGNUP_TERMS_VERSION } from "@/lib/legal-text";
import { exportUserData } from "@/server/data-export";
import { resetDatabase } from "./reset";

const mails = vi.hoisted(
  () => [] as { to: string; subject: string; text: string }[],
);
vi.mock("@/lib/mail", () => ({
  sendMail: async (mail: (typeof mails)[number]) => {
    mails.push(mail);
  },
}));

const PASSWORD = "uzun-bir-sifre";
const ORIGIN = "http://localhost:3000";

// Cloudflare'e gerçek istek atılmaz.
const realFetch = globalThis.fetch;
vi.stubGlobal("fetch", (async (input, init) =>
  String(input).includes("challenges.cloudflare.com")
    ? Response.json({ success: true, hostname: "localhost" })
    : realFetch(input, init)) satisfies typeof fetch);

function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "x-forwarded-for": "203.0.113.1",
        "x-captcha-response": "test",
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

const signUp = (username: string, email: string, extra: object = {}) =>
  post("/sign-up/email", {
    name: username,
    username,
    email,
    password: PASSWORD,
    ...extra,
  });

const signIn = (email: string, password = PASSWORD, ip = "203.0.113.1") =>
  post("/sign-in/email", { email, password }, { "x-forwarded-for": ip });

async function verifiedUser(username: string) {
  const email = `${username}@example.com`;
  expect((await signUp(username, email)).status).toBe(200);
  return db.user.update({ where: { email }, data: { emailVerified: true } });
}

async function lastLink(): Promise<string> {
  const mail = await vi.waitUntil(() => mails.at(-1));
  return /https?:\S+/.exec(mail.text)?.[0] ?? "";
}

beforeEach(async () => {
  await resetDatabase();
  await db.verification.deleteMany();
  await redis.flushdb();
  mails.length = 0;
});

afterAll(async () => {
  await redis.quit();
  await db.$disconnect();
});

describe("kayıt", () => {
  it("okuyucu olarak açar, şifreyi argon2id ile saklar, doğrulama ister", async () => {
    expect((await signUp("Kule_1", "Okur@Example.com")).status).toBe(200);

    const user = await db.user.findUniqueOrThrow({
      where: { email: "okur@example.com" },
      include: { accounts: true },
    });
    expect(user).toMatchObject({
      username: "kule_1",
      role: "READER",
      emailVerified: false,
    });
    expect(user.accounts[0]?.password).toMatch(/^\$argon2id\$/);
    expect((await signIn("okur@example.com")).status).toBe(403);
  });

  it("kabul edilen şartların sürümünü hesapla saklar, veri kopyasına koyar", async () => {
    const before = Date.now();
    expect((await signUp("kule_2", "sartlar@example.com")).status).toBe(200);
    const user = await db.user.findUniqueOrThrow({
      where: { email: "sartlar@example.com" },
    });
    expect(user.termsVersion).toBe(SIGNUP_TERMS_VERSION);
    expect(user.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(before);
    const copy = JSON.stringify(await exportUserData(user.id));
    expect(copy).toContain(`"termsVersion":"${SIGNUP_TERMS_VERSION}"`);
  });

  it("istemci şartlar sürümünü kendisi yazamaz", async () => {
    await signUp("kule_3", "sahte@example.com", {
      termsVersion: "1999-01-01",
      termsAcceptedAt: "1999-01-01T00:00:00Z",
    });
    const user = await db.user.findUnique({
      where: { email: "sahte@example.com" },
    });
    expect(user?.termsVersion ?? SIGNUP_TERMS_VERSION).toBe(
      SIGNUP_TERMS_VERSION,
    );
  });

  it("kayıtlı e-postayı yanıtta belli etmez, sahibine haber verir", async () => {
    const first = await signUp("kule_1", "okur@example.com");
    mails.length = 0;
    const second = await signUp("kule_2", "okur@example.com");

    expect(second.status).toBe(first.status);
    const [a, b] = [await first.json(), await second.json()];
    const shape = (value: Record<string, unknown>) =>
      Object.entries(value)
        .map(([key, v]) => `${key}:${v === null ? "null" : typeof v}`)
        .sort();
    expect(shape(b.user)).toEqual(shape(a.user));
    expect(b.user.id).toHaveLength(a.user.id.length);
    expect(b.user.role).toBe(a.user.role);

    await vi.waitUntil(() => mails.length === 1);
    expect(mails[0]?.subject).toContain("zaten hesabın var");
    expect(await db.user.count()).toBe(1);
  });

  it.each([
    ["rol", { role: "ADMIN" }],
    ["durum", { status: "ACTIVE" }],
    ["doğrulama", { emailVerified: true }],
    ["görsel", { image: "https://example.com/a.png" }],
    ["farklı ad", { name: "Zindan Destek" }],
    ["kısa şifre", { password: "kisa" }],
    ["ayrılmış ad", { name: "admin", username: "admin" }],
  ])("beklenmeyen girdiyi reddeder: %s", async (_, extra) => {
    const response = await signUp("kule_1", "a@example.com", extra);
    expect(response.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it("alınmış kullanıcı adını söyler", async () => {
    await signUp("kule_1", "a@example.com");
    const response = await signUp("KULE_1", "b@example.com");
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("USERNAME_IS_ALREADY_TAKEN");
  });

  it("bot doğrulaması olmadan kabul etmez", async () => {
    const response = await post(
      "/sign-up/email",
      {
        name: "kule_1",
        username: "kule_1",
        email: "a@example.com",
        password: PASSWORD,
      },
      { "x-captcha-response": "" },
    );
    expect(response.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });
});

describe("giriş", () => {
  it("yanlış şifre ile olmayan hesaba aynı yanıtı verir", async () => {
    await verifiedUser("kule_1");
    const wrong = await signIn("kule_1@example.com", "yanlis-bir-sifre");
    const missing = await signIn("yok@example.com");

    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual(await wrong.json());
  });

  it("oturumu veritabanında açar, çerezi korumalı verir", async () => {
    await verifiedUser("kule_1");
    const response = await signIn("kule_1@example.com");

    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(await db.session.count()).toBe(1);
  });

  it.each([
    { status: "SUSPENDED" as const },
    { deletedAt: new Date(Date.now() - 31 * 86_400_000) },
    { deletedAt: new Date(), purgedAt: new Date() },
  ])(
    "askıdaki veya bekleme süresi dolmuş hesaba oturum açmaz: %o",
    async (data) => {
      const user = await verifiedUser("kule_1");
      await db.user.update({ where: { id: user.id }, data });

      const response = await signIn("kule_1@example.com");
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("ACCOUNT_UNAVAILABLE");
      expect(await db.session.count()).toBe(0);
    },
  );

  it("30 gün içinde giriş, silinen hesabı geri açar", async () => {
    const user = await verifiedUser("kule_1");
    await db.user.update({
      where: { id: user.id },
      data: { deletedAt: new Date(Date.now() - 29 * 86_400_000) },
    });
    expect((await signIn("kule_1@example.com")).status).toBe(200);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.deletedAt).toBeNull();
  });

  it("aynı hesaba farklı IP'lerden denemeyi sınırlar", async () => {
    await verifiedUser("kule_1");
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      const ip = `203.0.113.${i + 1}`;
      const response = await signIn("kule_1@example.com", "yanlis-sifre", ip);
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it("aynı IP'den farklı hesaplara denemeyi sınırlar", async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) {
      last = (await signIn(`yok${i}@example.com`)).status;
    }
    expect(last).toBe(429);
  });

  it("başka siteden gelen isteği reddeder", async () => {
    await verifiedUser("kule_1");
    const response = await post(
      "/sign-in/email",
      { email: "kule_1@example.com", password: PASSWORD },
      { origin: "https://kotu.example", cookie: "a=b" },
    );
    expect(response.status).toBe(403);
  });

  it("başka siteye yönlendirmeyi reddeder", async () => {
    await verifiedUser("kule_1");
    const response = await post("/sign-in/email", {
      email: "kule_1@example.com",
      password: PASSWORD,
      callbackURL: "https://kotu.example",
    });
    expect(response.status).toBe(403);
  });
});

describe("şifre sıfırlama", () => {
  it("olmayan hesapta aynı yanıtı verir, e-posta atmaz", async () => {
    await verifiedUser("kule_1");
    await vi.waitUntil(() => mails.length === 1);
    mails.length = 0;
    const missing = await post("/request-password-reset", {
      email: "yok@example.com",
    });
    expect(mails).toHaveLength(0);
    const existing = await post("/request-password-reset", {
      email: "kule_1@example.com",
    });
    expect(missing.status).toBe(existing.status);
    expect(await missing.json()).toEqual(await existing.json());
  });

  it("şifreyi bir kez değiştirir, açık oturumları kapatır", async () => {
    await verifiedUser("kule_1");
    await signIn("kule_1@example.com");
    mails.length = 0;
    await post("/request-password-reset", { email: "kule_1@example.com" });
    const token = /reset-password\/([^?]+)/.exec(await lastLink())?.[1] ?? "";

    // Veritabanı sızsa bile bağlantı kullanılamaz.
    const stored = await db.verification.findMany();
    expect(JSON.stringify(stored)).not.toContain(token);

    const reset = (newPassword: string) =>
      post("/reset-password", { token, newPassword });
    expect((await reset("kisa")).status).toBe(400);
    expect((await reset("yepyeni-bir-sifre")).status).toBe(200);
    expect(await db.session.count()).toBe(0);
    expect((await reset("baska-bir-sifre")).status).toBe(400);
    expect((await signIn("kule_1@example.com")).status).toBe(401);
    expect(
      (await signIn("kule_1@example.com", "yepyeni-bir-sifre")).status,
    ).toBe(200);
  });
});

it("kapalı uçlar açılmaz", async () => {
  for (const path of ["/update-user", "/sign-in/username"]) {
    expect((await post(path, {})).status, path).toBe(404);
  }
});
