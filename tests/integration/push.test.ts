import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { pushSubscriptionSchema } from "@/lib/validators/push";
import { exportUserData } from "@/server/data-export";
import {
  announceChapters,
  saveNotificationSettings,
} from "@/server/notifications";
import { deletePushSubscription, savePushSubscription } from "@/server/push";
import { resetDatabase } from "./reset";

vi.hoisted(() => {
  process.env.VAPID_PUBLIC_KEY = "test-acik-anahtar";
  process.env.VAPID_PRIVATE_KEY = "test-gizli-anahtar";
  process.env.VAPID_SUBJECT = "mailto:destek@example.com";
});
const push = vi.hoisted(() => {
  class WebPushError extends Error {
    constructor(
      message: string,
      public statusCode: number,
    ) {
      super(message);
    }
  }
  return { sendNotification: vi.fn(), WebPushError };
});
vi.mock("web-push", () => push);
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn() }));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));

const now = new Date();
const keys = {
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA",
  auth: "tBHItJI5svbpez7KI4CCXg",
};
const endpoint = (name: string) =>
  `https://fcm.googleapis.com/fcm/send/${name}`;

async function createUser(username: string, adultConfirmedAt?: Date) {
  return db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      emailVerified: true,
      username,
      adultConfirmedAt,
    },
  });
}

async function createWork(authorId: string, ageRating: AgeRating = "GENERAL") {
  return db.work.create({
    data: {
      authorId,
      title: "Sessiz Liman",
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: {
          number: 3,
          title: "",
          wordCount: 5,
          status: "PUBLISHED",
          publishedAt: now,
        },
      },
    },
    include: { chapters: true },
  });
}

const sentTo = () =>
  push.sendNotification.mock.calls.map(([subscription, payload]) => ({
    endpoint: (subscription as { endpoint: string }).endpoint,
    message: JSON.parse(payload as string) as Record<string, string>,
  }));

beforeEach(async () => {
  await resetDatabase();
  push.sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
});

afterAll(async () => {
  await db.$disconnect();
  redis.disconnect();
});

describe("abonelik", () => {
  it("yalnızca bilinen bildirim servislerini kabul eder", () => {
    const ok = (url: string) =>
      pushSubscriptionSchema.safeParse({ endpoint: url, keys }).success;
    expect(ok(endpoint("a"))).toBe(true);
    expect(ok("https://updates.push.services.mozilla.com/wpush/v2/a")).toBe(
      true,
    );
    expect(ok("https://web.push.apple.com/a")).toBe(true);
    expect(ok("https://wns2-db5p.notify.windows.com/w/?token=a")).toBe(true);
    // Sunucu bu adrese istek atar: iç ağ ve düz http olmaz.
    expect(ok("http://fcm.googleapis.com/fcm/send/a")).toBe(false);
    expect(ok("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(ok("https://localhost:6379/")).toBe(false);
    expect(ok("https://fcm.googleapis.com.saldirgan.com/a")).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: endpoint("a"),
        keys: { ...keys, auth: "<script>" },
      }).success,
    ).toBe(false);
  });

  it("tarayıcı başka hesapla abone olunca ona geçer, kişi başına en çok 10", async () => {
    const ali = await createUser("ali");
    const veli = await createUser("veli");
    await savePushSubscription(ali.id, { endpoint: endpoint("ortak"), keys });
    await savePushSubscription(veli.id, { endpoint: endpoint("ortak"), keys });
    const shared = await db.pushSubscription.findMany({
      where: { endpoint: endpoint("ortak") },
    });
    expect(shared.map(({ userId }) => userId)).toEqual([veli.id]);

    for (let i = 0; i < 11; i++) {
      await savePushSubscription(ali.id, { endpoint: endpoint(`t${i}`), keys });
    }
    const rows = await db.pushSubscription.findMany({
      where: { userId: ali.id },
    });
    expect(rows).toHaveLength(10);
    expect(rows.map((row) => row.endpoint)).not.toContain(endpoint("t0"));
  });

  it("başkasının aboneliği silinemez; dışa aktarımda anahtarlar yok", async () => {
    const ali = await createUser("ali");
    const veli = await createUser("veli");
    await savePushSubscription(ali.id, { endpoint: endpoint("ali"), keys });
    await deletePushSubscription(veli.id, endpoint("ali"));
    expect(await db.pushSubscription.count()).toBe(1);

    const exported = JSON.stringify(await exportUserData(ali.id));
    expect(exported).toContain(endpoint("ali"));
    expect(exported).not.toContain(keys.auth);

    await deletePushSubscription(ali.id, endpoint("ali"));
    expect(await db.pushSubscription.count()).toBe(0);
  });
});

describe("yeni bölüm duyurusu", () => {
  it("takipçinin tarayıcılarına eser adı ve bölüm bağlantısıyla gider", async () => {
    const author = await createUser("yazar");
    const ali = await createUser("ali");
    const veli = await createUser("veli");
    const ayse = await createUser("ayse");
    const work = await createWork(author.id);
    await db.follow.createMany({
      data: [
        { userId: ali.id, workId: work.id },
        { userId: veli.id, authorId: author.id },
      ],
    });
    // Ayşe takip etmiyor; Veli yeni bölüm bildirimini kapatmış.
    await saveNotificationSettings(veli.id, {
      newChapter: false,
      reply: true,
      follower: true,
      emailDigest: false,
    });
    for (const [user, name] of [
      [ali, "ali-1"],
      [ali, "ali-2"],
      [veli, "veli"],
      [ayse, "ayse"],
      [author, "yazar"],
    ] as const)
      await savePushSubscription(user.id, { endpoint: endpoint(name), keys });

    expect(await announceChapters()).toBe(1);
    const sent = sentTo();
    expect(sent.map((s) => s.endpoint).sort()).toEqual([
      endpoint("ali-1"),
      endpoint("ali-2"),
    ]);
    expect(sent[0]!.message).toEqual({
      title: "Sessiz Liman",
      body: "Bölüm 3 yayımlandı",
      url: `/oku/${work.slug}/${work.chapters[0]!.id}`,
      tag: `chapter:${work.id}`,
    });
    // Site içi bildirim de yazıldı, ikinci turda yeniden gönderilmez.
    expect(await db.notification.count({ where: { userId: ali.id } })).toBe(1);
    expect(await announceChapters()).toBe(0);
    expect(push.sendNotification).toHaveBeenCalledTimes(2);
  });

  it("+18 eserde kilit ekranına eser adı yazılmaz", async () => {
    const author = await createUser("yazar");
    const adult = await createUser("ali", now);
    const minor = await createUser("veli");
    const work = await createWork(author.id, "AGE_18");
    await db.follow.createMany({
      data: [
        { userId: adult.id, workId: work.id },
        { userId: minor.id, workId: work.id },
      ],
    });
    await savePushSubscription(adult.id, { endpoint: endpoint("ali"), keys });
    await savePushSubscription(minor.id, { endpoint: endpoint("veli"), keys });

    await announceChapters();
    const sent = sentTo();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.endpoint).toBe(endpoint("ali"));
    expect(sent[0]!.message.title).not.toContain("Sessiz");
    expect(sent[0]!.message.body).not.toContain("Sessiz");
    expect(sent[0]!.message.url).toBe("/bildirimler");
  });

  it("biten abonelik silinir, geçici hata aboneliği bırakır", async () => {
    const author = await createUser("yazar");
    const ali = await createUser("ali");
    const work = await createWork(author.id);
    await db.follow.create({ data: { userId: ali.id, workId: work.id } });
    await savePushSubscription(ali.id, { endpoint: endpoint("bitti"), keys });
    await savePushSubscription(ali.id, { endpoint: endpoint("gecici"), keys });
    push.sendNotification.mockImplementation(async ({ endpoint: url }) => {
      throw new push.WebPushError("hata", url.endsWith("bitti") ? 410 : 503);
    });

    expect(await announceChapters()).toBe(1);
    const left = await db.pushSubscription.findMany({
      select: { endpoint: true },
    });
    expect(left).toEqual([{ endpoint: endpoint("gecici") }]);
    // Tarayıcı bildirimi gitmese de bölüm duyuruldu.
    expect(await db.notification.count({ where: { userId: ali.id } })).toBe(1);
  });
});
