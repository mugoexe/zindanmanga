import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  MASKED_DOMAIN,
  leftoverEmails,
  sanitizeDatabase,
} from "@/ops/sanitize-db";
import { resetDatabase } from "./reset";

beforeEach(resetDatabase);
afterAll(() => db.$disconnect());

async function realUser(email: string) {
  const user = await db.user.create({
    data: {
      email,
      name: "Ayşe Gerçek",
      username: `ayse${crypto.randomUUID().slice(0, 6)}`,
      image: "https://ornek.test/a.png",
      twoFactorEnabled: true,
      profile: {
        create: { bio: "İzmir'de yaşıyorum", links: ["https://x.test/ayse"] },
      },
      accounts: {
        create: {
          providerId: "credential",
          accountId: email,
          password: "özet",
        },
      },
      sessions: {
        create: {
          token: crypto.randomUUID(),
          expiresAt: new Date(Date.now() + 3_600_000),
          ipAddress: "203.0.113.7",
          userAgent: "Firefox",
        },
      },
      addresses: {
        create: {
          label: "Ev",
          fullName: "Ayşe Gerçek",
          phone: "5321234567",
          city: "İzmir",
          district: "Konak",
          line: "Gerçek Cad. 12/3",
          postalCode: "35000",
        },
      },
    },
  });
  await db.twoFactor.create({
    data: { userId: user.id, secret: "sır", backupCodes: "kodlar" },
  });
  return user;
}

describe("staging kopyası maskeleme", () => {
  it("kişisel veriyi ve giriş bilgilerini kaldırır", async () => {
    const a = await realUser("ayse@gercek.test");
    await realUser("mehmet@gercek.test");
    await db.verification.create({
      data: {
        identifier: "ayse@gercek.test",
        value: "kod",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const report = await sanitizeDatabase(db);
    expect(report.users).toBe(2);
    expect(report.deleted).toEqual({
      session: 2,
      account: 2,
      verification: 1,
      twoFactor: 2,
    });
    expect(await leftoverEmails(db)).toBe(0);

    const user = await db.user.findUniqueOrThrow({
      where: { id: a.id },
      include: { profile: true, addresses: true },
    });
    expect(user.email.endsWith(`@${MASKED_DOMAIN}`)).toBe(true);
    expect(user.name).not.toContain("Ayşe");
    expect(user.username).not.toContain("ayse");
    expect(user.image).toBeNull();
    expect(user.twoFactorEnabled).toBe(false);
    expect(user.profile).toMatchObject({ bio: null, links: [] });
    expect(user.addresses[0]).toMatchObject({
      fullName: "Deneme Alıcı",
      phone: "5000000000",
      postalCode: null,
    });
    expect(JSON.stringify(user)).not.toMatch(/Gerçek|5321234567|gercek/);
  });

  it("ikinci kez çalıştırmak zararsızdır", async () => {
    await realUser("ayse@gercek.test");
    await sanitizeDatabase(db);
    const again = await sanitizeDatabase(db);
    expect(again.users).toBe(1);
    expect(await leftoverEmails(db)).toBe(0);
  });
});
