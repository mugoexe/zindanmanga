import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

beforeEach(async () => {
  await db.user.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("kullanıcı", () => {
  it("okuyucu ve aktif olarak, yaş onayı olmadan açılır", async () => {
    const user = await db.user.create({ data: { email: "a@example.com" } });

    expect(user).toMatchObject({
      role: "READER",
      status: "ACTIVE",
      adultConfirmedAt: null,
      deletedAt: null,
    });
  });

  it("aynı e-posta, harf büyüklüğü farklı olsa da ikinci kez alınamaz", async () => {
    await db.user.create({ data: { email: "okur@example.com" } });

    await expect(
      db.user.create({ data: { email: "Okur@Example.com" } }),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(
      await db.user.findUnique({ where: { email: "OKUR@example.com" } }),
    ).not.toBeNull();
  });

  it("aynı kullanıcı adı, harf büyüklüğü farklı olsa da ikinci kez alınamaz", async () => {
    await db.user.create({
      data: { email: "a@example.com", username: "kule" },
    });

    await expect(
      db.user.create({ data: { email: "b@example.com", username: "KULE" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("kullanıcı adı seçmemiş birden çok hesap olabilir", async () => {
    await db.user.create({ data: { email: "a@example.com" } });
    await db.user.create({ data: { email: "b@example.com" } });

    expect(await db.user.count()).toBe(2);
  });

  it.each(["ab", "kule bekçisi", "ışık", "a".repeat(21)])(
    "geçersiz kullanıcı adını reddeder: %s",
    async (username) => {
      await expect(
        db.user.create({ data: { email: "a@example.com", username } }),
      ).rejects.toThrow(/User_username_format/);
    },
  );

  it("silinince profil, hesap ve oturumları da silinir", async () => {
    const user = await db.user.create({
      data: {
        email: "a@example.com",
        profile: { create: { displayName: "A" } },
        accounts: {
          create: { type: "oidc", provider: "google", providerAccountId: "1" },
        },
        sessions: { create: { sessionToken: "s", expires: new Date() } },
      },
    });
    await db.user.delete({ where: { id: user.id } });

    expect(await db.profile.count()).toBe(0);
    expect(await db.account.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
  });
});
