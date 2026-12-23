import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { removeAvatar, setAvatar } from "@/server/avatar";
import {
  hasRole,
  requireOwner,
  requireRole,
  requireUser,
} from "@/server/guards";
import { chooseUsername, getPublicProfile } from "@/server/profile";
import { revokeOtherSessions, revokeSession } from "@/server/sessions";
import { resetDatabase } from "./reset";

const stored = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/storage", () => ({
  putObject: async (key: string) => void stored.add(key),
  deleteObject: async (key: string) => void stored.delete(key),
}));

const current = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => current.user }));

const createUser = (username: string | null, data: object = {}) =>
  db.user.create({
    data: {
      name: "A",
      email: `${username ?? "adsiz"}@example.com`,
      username,
      ...data,
    },
  });

const createSession = (userId: string, token: string) =>
  db.session.create({
    data: { userId, token, expiresAt: new Date(Date.now() + 60_000) },
  });

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  stored.clear();
  current.user = null;
});

afterAll(async () => {
  await redis.quit();
  await db.$disconnect();
});

describe("yetki", () => {
  const NOT_FOUND = { digest: expect.stringContaining("404") };

  it("girişsiz kişiyi girişe yollar, geldiği adresi taşır", async () => {
    await expect(requireUser("/hesap")).rejects.toMatchObject({
      digest: expect.stringContaining("/giris?sonra=%2Fhesap"),
    });
  });

  it("yalnızca admin her role sayılır", () => {
    for (const role of Object.values(Role)) {
      expect(hasRole(role, [])).toBe(role === Role.ADMIN);
    }
    expect(hasRole(Role.MODERATOR, [Role.MODERATOR])).toBe(true);
    expect(hasRole(Role.EDITOR, [Role.MODERATOR])).toBe(false);
  });

  it("rolü yetmeyene ve sahibi olmayana 404 verir", async () => {
    current.user = { id: "a", role: Role.READER };
    await expect(requireRole("/admin")).rejects.toMatchObject(NOT_FOUND);
    await expect(requireOwner("/", "b")).rejects.toMatchObject(NOT_FOUND);
    await expect(requireOwner("/", "a")).resolves.toMatchObject({ id: "a" });

    current.user = { id: "a", role: Role.ADMIN };
    await expect(requireRole("/admin")).resolves.toMatchObject({ id: "a" });
    await expect(requireOwner("/", "b")).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("oturumlar", () => {
  it("başkasının oturumunu kapatamaz", async () => {
    const [a, b] = [await createUser("aaa"), await createUser("bbb")];
    const session = await createSession(b.id, "b1");

    expect(await revokeSession(a.id, session.id)).toBe(false);
    expect(await db.session.count()).toBe(1);
    expect(await revokeSession(b.id, session.id)).toBe(true);
  });

  it("diğerlerini kapatınca bu cihaz ve başka kullanıcılar kalır", async () => {
    const [a, b] = [await createUser("aaa"), await createUser("bbb")];
    const keep = await createSession(a.id, "a1");
    await createSession(a.id, "a2");
    await createSession(b.id, "b1");

    await revokeOtherSessions(a.id, keep.id);
    const tokens = (await db.session.findMany()).map(({ token }) => token);
    expect(tokens.sort()).toEqual(["a1", "b1"]);
  });
});

describe("profil", () => {
  it("özel alanları hiç okumaz", async () => {
    await createUser("kule_1");
    const profile = await getPublicProfile("KULE_1");
    expect(Object.keys(profile ?? {}).sort()).toEqual(
      [
        "createdAt",
        "id",
        "image",
        "name",
        "premium",
        "profile",
        "username",
      ].sort(),
    );
  });

  it.each([{ status: "SUSPENDED" }, { deletedAt: new Date() }])(
    "askıdaki veya silinmiş hesabı göstermez: %o",
    async (data) => {
      await createUser("kule_1", data);
      expect(await getPublicProfile("kule_1")).toBeNull();
    },
  );

  it("kullanıcı adı bir kez seçilir", async () => {
    await createUser("kule_1");
    const user = await createUser(null);

    expect((await chooseUsername(user.id, "Kule_1")).error?.code).toBe(
      "USERNAME_IS_ALREADY_TAKEN",
    );
    expect((await chooseUsername(user.id, "Fener")).error).toBeNull();
    expect((await chooseUsername(user.id, "baska")).error?.code).toBe(
      "USERNAME_ALREADY_SET",
    );
    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(saved.username).toBe("fener");
  });
});

describe("profil görseli", () => {
  async function png(): Promise<File> {
    const data = await sharp({
      create: { width: 9, height: 9, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    return new File([new Uint8Array(data)], "a.png");
  }
  const imageOf = async (id: string) =>
    (await db.user.findUniqueOrThrow({ where: { id } })).image;

  it("yenisi gelince eskisini depodan siler", async () => {
    const { id } = await createUser("kule_1");
    expect((await setAvatar(id, await png())).error).toBeNull();
    const first = await imageOf(id);
    await setAvatar(id, await png());

    expect(await imageOf(id)).not.toBe(first);
    expect(stored.size).toBe(1);
    await removeAvatar(id);
    expect(await imageOf(id)).toBeNull();
    expect(stored.size).toBe(0);
  });

  it("sahte ve büyük dosyayı saklamaz", async () => {
    const { id } = await createUser("kule_1");
    const fake = new File(["<script>"], "a.png", { type: "image/png" });
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "b.png");

    expect((await setAvatar(id, fake)).error?.code).toBe("INVALID_IMAGE");
    expect((await setAvatar(id, big)).error?.code).toBe("IMAGE_TOO_LARGE");
    expect(await imageOf(id)).toBeNull();
    expect(stored.size).toBe(0);
  });
});
