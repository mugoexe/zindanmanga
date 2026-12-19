import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { announcementSchema } from "@/lib/validators/admin";
import {
  createAnnouncement,
  createGenre,
  endAnnouncement,
  getActiveAnnouncement,
  getDashboard,
  moveGenre,
  renameGenre,
  renameTag,
  searchUsers,
  setRole,
  setStatus,
} from "@/server/admin";
import { resetDatabase } from "./reset";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag,
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

async function createUser(username: string, role: Role = "READER") {
  return db.user.create({
    data: { name: username, email: `${username}@example.com`, username, role },
  });
}

let admin: Awaited<ReturnType<typeof createUser>>;
let ali: Awaited<ReturnType<typeof createUser>>;

const status = async (result: Promise<{ error: { status: number } | null }>) =>
  (await result).error?.status ?? 200;
const audit = () =>
  db.auditLog.findMany({
    orderBy: { createdAt: "asc" },
    select: { action: true, actorId: true, targetId: true, details: true },
  });

const GENRE = "bilim-kurgu-distopya";

beforeEach(async () => {
  await resetDatabase();
  // Türler sıfırlamada silinmez (migrasyonla gelir); testin eklediği silinir.
  await db.genre.deleteMany({ where: { slug: GENRE } });
  await redis.flushdb();
  revalidateTag.mockClear();
  admin = await createUser("yonetici_1", "ADMIN");
  ali = await createUser("ali_1");
});

afterAll(async () => {
  await resetDatabase();
  await db.genre.deleteMany({ where: { slug: GENRE } });
  await db.$disconnect();
  redis.disconnect();
});

describe("kullanıcılar", () => {
  it("rol değişir ve kayda geçer; kendi rolü ve son yönetici değişmez", async () => {
    expect(await status(setRole(admin, ali.id, "MODERATOR"))).toBe(200);
    expect(await status(setRole(admin, admin.id, "READER"))).toBe(403);
    const other = await createUser("yonetici_2", "ADMIN");
    // İki yönetici varken biri ötekini düşürebilir, sonuncusu düşürülemez.
    expect(await status(setRole(admin, other.id, "READER"))).toBe(200);
    expect(await status(setRole(other, admin.id, "READER"))).toBe(409);
    expect(await audit()).toEqual([
      {
        action: "ROLE_CHANGED",
        actorId: admin.id,
        targetId: ali.id,
        details: { from: "READER", to: "MODERATOR" },
      },
      {
        action: "ROLE_CHANGED",
        actorId: admin.id,
        targetId: other.id,
        details: { from: "ADMIN", to: "READER" },
      },
    ]);
  });

  it("hesap kapanınca oturumlar silinir; yönetici ve kendisi kapatılamaz", async () => {
    await db.session.create({
      data: {
        userId: ali.id,
        token: "t",
        expiresAt: new Date(Date.now() + 1e7),
      },
    });
    expect(
      await status(setStatus(admin, ali.id, "SUSPENDED", "Ele geçirilmiş")),
    ).toBe(200);
    expect(await db.session.count()).toBe(0);
    const other = await createUser("yonetici_2", "ADMIN");
    expect(await status(setStatus(admin, other.id, "SUSPENDED", "x"))).toBe(
      403,
    );
    expect(await status(setStatus(admin, admin.id, "SUSPENDED", "x"))).toBe(
      403,
    );
    expect((await audit())[0]).toMatchObject({
      action: "STATUS_CHANGED",
      details: { from: "ACTIVE", to: "SUSPENDED", note: "Ele geçirilmiş" },
    });
  });

  it("e-posta, kullanıcı adı ve adda büyük-küçük harf gözetmeden arar", async () => {
    await db.user.update({ where: { id: ali.id }, data: { name: "Ali Işık" } });
    // Veritabanı Türkçe I/ı dönüşümünü bilmez: "IŞIK" değil "Şık" bulur.
    for (const query of ["ALI_1@EXAMPLE", "Ali_", "Şık"]) {
      expect(
        (await searchUsers(query)).items.map(({ id }) => id),
        query,
      ).toEqual([ali.id]);
    }
    expect((await searchUsers("")).items).toHaveLength(2);
  });

  it("kayıt değiştirilemez", async () => {
    await setRole(admin, ali.id, "AUTHOR");
    const row = await db.auditLog.findFirstOrThrow();
    await expect(db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(
      /değiştirilemez/,
    );
  });

  it("özet sayıları", async () => {
    await db.session.create({
      data: {
        userId: ali.id,
        token: "t",
        expiresAt: new Date(Date.now() + 1e7),
      },
    });
    expect(await getDashboard()).toMatchObject({
      users: 2,
      newUsers: 2,
      activeUsers: 1,
      works: 0,
      openReports: 0,
      openAppeals: 0,
    });
  });
});

describe("türler ve etiketler", () => {
  it("tür eklenir, adı değişir, sırası kayar; adresi değişmez", async () => {
    expect(await status(createGenre(admin, "Bilim Kurgu Distopya"))).toBe(200);
    expect(await status(createGenre(admin, "Bilim Kurgu Distopya"))).toBe(409);
    const created = await db.genre.findUniqueOrThrow({
      where: { slug: "bilim-kurgu-distopya" },
    });
    expect(await status(renameGenre(admin, created.slug, "Distopya"))).toBe(
      200,
    );
    expect(await status(renameGenre(admin, created.slug, "Dram"))).toBe(409);
    await moveGenre(admin, created.slug, "up");
    const moved = await db.genre.findUniqueOrThrow({
      where: { slug: created.slug },
    });
    expect(moved).toMatchObject({ name: "Distopya" });
    expect(moved.order).toBeLessThan(created.order);
  });

  it("etiketin yalnızca yazılışı düzeltilebilir", async () => {
    const tag = await db.tag.create({
      data: { slug: "kayip-sehir", name: "kayıp şehir" },
    });
    expect(await status(renameTag(admin, tag.id, "Kayıp Şehir"))).toBe(200);
    expect(await status(renameTag(admin, tag.id, "Deniz"))).toBe(409);
    expect(
      await db.tag.findUniqueOrThrow({ where: { id: tag.id } }),
    ).toMatchObject({ name: "Kayıp Şehir", slug: "kayip-sehir" });
  });
});

describe("duyurular", () => {
  it("en yeni açık duyuru görünür, bitince kaybolur, önbellek tazelenir", async () => {
    await createAnnouncement(admin, { text: "Eski", href: "" });
    await createAnnouncement(admin, { text: "Bakım bu gece", href: "/kesfet" });
    expect(await getActiveAnnouncement()).toMatchObject({
      text: "Bakım bu gece",
      href: "/kesfet",
    });
    const active = await getActiveAnnouncement();
    await endAnnouncement(admin, active?.id ?? "");
    expect((await getActiveAnnouncement())?.text).toBe("Eski");
    expect(revalidateTag).toHaveBeenCalledWith("announcement", { expire: 0 });
  });

  it("bağlantı yalnızca site içi yol veya https olabilir", () => {
    const ok = (href: string) =>
      announcementSchema.safeParse({ text: "a", href }).success;
    expect(ok("")).toBe(true);
    expect(ok("/kesfet?tur=dram")).toBe(true);
    expect(ok("https://example.com/a")).toBe(true);
    for (const bad of [
      "//kotu.example",
      "javascript:alert(1)",
      "http://example.com",
      "/\\kotu.example",
      "kesfet",
    ]) {
      expect(ok(bad)).toBe(false);
    }
  });
});
