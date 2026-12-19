import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  countStrikes,
  decideClaim,
  getClaim,
  listClaims,
  submitClaim,
} from "@/server/copyright";
import {
  appeal,
  decideAppeal,
  getCase,
  listAppeals,
  listOwnDecisions,
} from "@/server/moderation";
import { listNotifications } from "@/server/notifications";
import { getPublicChapter, getPublicWork } from "@/server/public-works";
import { resetDatabase } from "./reset";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mail", () => ({ sendMail }));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();

async function createUser(username: string, role: Role = "READER") {
  return db.user.create({
    data: { name: username, email: `${username}@example.com`, username, role },
  });
}

let author: Awaited<ReturnType<typeof createUser>>;
let mod: Awaited<ReturnType<typeof createUser>>;
let mod2: Awaited<ReturnType<typeof createUser>>;

async function createWork(ageRating: "GENERAL" | "AGE_18" = "GENERAL") {
  const slug = `kopya-${randomUUID()}`;
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Kopya Eser",
      slug,
      synopsis: "Başkasının romanı.",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
      },
    },
    include: { chapters: true },
  });
  return { ...work, chapter: work.chapters[0]?.id ?? "" };
}

const claim = (url: string, email = "yayinevi@example.com") => ({
  url,
  name: "Örnek Yayınevi",
  email,
  original: "ISBN 978-0-00-000000-0",
  evidence: "Birinci bölüm kitabın ilk bölümünün aynısıdır.",
  statement: "on" as const,
});

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  sendMail.mockReset();
  author = await createUser("yazar_1", "AUTHOR");
  mod = await createUser("mod_1", "MODERATOR");
  mod2 = await createUser("mod_2", "MODERATOR");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("telif bildirimi", () => {
  it("eser ve bölüm adresini, tam bağlantı olarak da tanır; yaş sınıfına bakmaz", async () => {
    const work = await createWork("AGE_18");
    const byPath = await submitClaim(
      claim(`/eser/${work.slug}`),
      null,
      "1.1.1.1",
    );
    expect(byPath.claimId).toBeTruthy();
    const full = await submitClaim(
      claim(`https://zindan.example/oku/${work.slug}/${work.chapter}?a=1`),
      null,
      "1.1.1.1",
    );
    expect(full.error).toBeNull();
    expect((await getClaim(full.claimId ?? ""))?.targetType).toBe("CHAPTER");
    for (const url of ["/eser/yok-boyle", "/kesfet", "javascript:alert(1)"]) {
      expect((await submitClaim(claim(url), null, "2.2.2.2")).error?.code).toBe(
        "CLAIM_NOT_FOUND",
      );
    }
  });

  it("IP ve e-posta başına sınırlıdır", async () => {
    const work = await createWork();
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(
        (
          await submitClaim(
            claim(`/eser/${work.slug}`, `k${i}@example.com`),
            null,
            "3.3.3.3",
          )
        ).error?.status ?? 200,
      );
    }
    expect(results).toEqual([200, 200, 200, 200, 200, 429]);
  });
});

describe("karar ve karşı bildirim", () => {
  it("kaldırılan içerik gizlenir, iki taraf haber alır; karşı bildirimle geri gelir", async () => {
    const work = await createWork();
    const { claimId = "" } = await submitClaim(
      claim(`/oku/${work.slug}/${work.chapter}`),
      null,
      "1.1.1.1",
    );
    expect((await listClaims()).map(({ id }) => id)).toEqual([claimId]);
    expect((await decideClaim(author, claimId, true, "x")).error?.status).toBe(
      403,
    );
    expect((await decideClaim(mod, claimId, true, "Kopya.")).error).toBeNull();
    expect(
      (await decideClaim(mod, claimId, true, "Kopya.")).error?.status,
    ).toBe(404);

    expect(await getPublicChapter(work.slug, work.chapter)).toBeNull();
    expect(await listClaims()).toEqual([]);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "yayinevi@example.com",
        text: expect.stringContaining("yayından kaldırıldı") as string,
      }),
    );
    expect(
      (await listNotifications({ id: author.id, adultConfirmedAt: null }))
        .items[0]?.text,
    ).toBe("İçeriğin bir telif bildirimi üzerine kaldırıldı");
    expect(await countStrikes(author.id)).toBe(1);

    const [decision] = await listOwnDecisions(author.id);
    expect(decision).toMatchObject({
      kind: "COPYRIGHT_REMOVED",
      canAppeal: true,
    });
    await appeal(author.id, decision?.id ?? "", "Bu benim kendi romanım.");
    const [open] = await listAppeals();
    await decideAppeal(mod2, open?.id ?? "", {
      decision: "accept",
      note: "Yazar yayın sözleşmesini gösterdi.",
    });
    expect(await getPublicChapter(work.slug, work.chapter)).not.toBeNull();
    expect((await getClaim(claimId))?.status).toBe("RESTORED");
    expect(await countStrikes(author.id)).toBe(0);
    expect(sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("yeniden yayımlandı") as string,
      }),
    );
  });

  it("reddedilen bildirimde içerik kalır, bildiren haber alır", async () => {
    const work = await createWork();
    const { claimId = "" } = await submitClaim(
      claim(`/eser/${work.slug}`),
      null,
      "1.1.1.1",
    );
    await decideClaim(mod, claimId, false, "Benzerlik yok.");
    expect(await getPublicWork(work.slug)).not.toBeNull();
    expect(sendMail.mock.calls[0]?.[0]).toMatchObject({
      text: expect.stringContaining("kaldırılmadı") as string,
    });
    expect(await listOwnDecisions(author.id)).toEqual([]);
  });

  it("3 kesinleşmiş ihlalde hesap kapatma önerilir", async () => {
    for (let i = 0; i < 3; i++) {
      const work = await createWork();
      const { claimId = "" } = await submitClaim(
        claim(`/eser/${work.slug}`, `k${i}@example.com`),
        null,
        `9.9.9.${i}`,
      );
      await decideClaim(mod, claimId, true, "Kopya.");
    }
    expect(await countStrikes(author.id)).toBe(3);
    expect((await getCase({ type: "USER", id: author.id }))?.suggested).toBe(
      "BAN",
    );
  });
});
