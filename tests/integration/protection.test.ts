import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { slugify } from "@/lib/slug";
import {
  getPendingChapter,
  listPendingChapters,
  reviewChapter,
  setChapterStatus,
} from "@/server/chapters";
import { addComment } from "@/server/comments";
import { addTerm, forgetTerms } from "@/server/content-filter";
import {
  decide,
  listOwnDecisions,
  listQueue,
  report,
} from "@/server/moderation";
import { countUnread, listNotifications } from "@/server/notifications";
import { getPublicWork } from "@/server/public-works";
import { updateProfile } from "@/server/profile";
import { saveRating } from "@/server/ratings";
import { saveSettings } from "@/server/settings";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();
const old = new Date(now.getTime() - 10 * 86_400_000);

async function createUser(
  username: string,
  role: Role = "READER",
  createdAt = old,
) {
  const user = await db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      role,
      createdAt,
      emailVerified: true,
    },
  });
  return { ...user, mutedUntil: null as Date | null };
}
type TestUser = Awaited<ReturnType<typeof createUser>>;

let admin: TestUser;
let author: TestUser;
let ali: TestUser;
let mod: TestUser;

async function publishedWork(title = "Kule") {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title,
      slug: slugify(`${title} ${randomUUID().slice(0, 6)}`),
      synopsis: "",
      genreSlug: "dram",
      ageRating: "GENERAL",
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

const comment = (user: TestUser, workId: string, body: string) =>
  addComment(user, { kind: "work", id: workId }, { body, isSpoiler: false });
const code = async (result: Promise<{ error: { code?: string } | null }>) =>
  (await result).error?.code ?? "OK";

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  forgetTerms();
  admin = await createUser("yonetici_1", "ADMIN");
  author = await createUser("yazar_1", "AUTHOR");
  ali = await createUser("ali_1");
  mod = await createUser("mod_1", "MODERATOR");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("yasaklı ifade", () => {
  it("engellenen metin kaydedilmez, incelenecek olan kaydedilir ve kuyruğa düşer", async () => {
    const work = await publishedWork();
    await addTerm(admin.id, "Dolandırıcı", "BLOCK");
    await addTerm(admin.id, "kumar sitesi", "REVIEW");
    expect(
      await code(comment(ali, work.id, "Yazar d o l a n d ı r ı c ı")),
    ).toBe("BLOCKED_TERMS");
    expect(await db.comment.count()).toBe(0);
    expect(await code(comment(ali, work.id, "Bu bir KUMAR SİTESİ mi?"))).toBe(
      "OK",
    );
    expect(await db.comment.count()).toBe(1);
    const [queued] = await listQueue();
    expect(queued).toMatchObject({ type: "COMMENT", reasons: ["FILTER"] });
    expect(await db.report.findFirst()).toMatchObject({ reporterId: null });
  });

  it("inceleme, eser bilgileri ve profilde de çalışır", async () => {
    await addTerm(admin.id, "küfürlü", "BLOCK");
    const work = await publishedWork();
    await db.readingProgress.create({
      data: {
        userId: ali.id,
        workId: work.id,
        chapterId: work.chapter,
        position: 1,
      },
    });
    expect(
      await code(
        saveRating(ali, work.id, {
          score: 1,
          review: "KÜFÜRLÜ",
          isSpoiler: false,
        }),
      ),
    ).toBe("BLOCKED_TERMS");
    const input = {
      title: "Temiz",
      genre: "dram",
      synopsis: "",
      tags: ["küfürlü"],
      ageRating: "GENERAL" as const,
      stage: "ONGOING" as const,
      warnings: [],
    };
    expect(await code(createWork(author, input))).toBe("BLOCKED_TERMS");
    expect(
      await code(
        updateProfile(ali.id, { name: "küfürlü ali", bio: "", links: [] }),
      ),
    ).toBe("BLOCKED_TERMS");
    // Listede olmayanı engellemez.
    expect(await code(createWork(author, { ...input, tags: [] }))).toBe("OK");
  });
});

describe("yeni hesap", () => {
  it("ilk 3 gün bağlantı paylaşamaz, dakikada en fazla 2 yorum yazar", async () => {
    const work = await publishedWork();
    const fresh = await createUser("yeni_1", "READER", now);
    expect(await code(comment(fresh, work.id, "bakın https://a.co"))).toBe(
      "NEW_ACCOUNT_LINKS",
    );
    expect(await code(comment(ali, work.id, "bakın https://a.co"))).toBe("OK");
    await redis.flushdb();
    expect(await code(comment(fresh, work.id, "Merhaba 1"))).toBe("OK");
    expect(await code(comment(fresh, work.id, "Merhaba 2"))).toBe("OK");
    expect((await comment(fresh, work.id, "Merhaba 3")).error?.status).toBe(
      429,
    );
  });
});

describe("ilk bölüm onayı", () => {
  async function draftWork(owner: TestUser) {
    const work = await db.work.create({
      data: {
        authorId: owner.id,
        title: "İlk",
        slug: `ilk-${randomUUID()}`,
        synopsis: "",
        genreSlug: "dram",
        ageRating: "GENERAL",
        originalConfirmedAt: now,
        chapters: {
          create: [1, 2].map((number) => ({
            number,
            title: "",
            wordCount: 10,
            text: {
              create: {
                content: {
                  type: "doc",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Metin" }],
                    },
                  ],
                },
              },
            },
          })),
        },
      },
      include: { chapters: { orderBy: { number: "asc" } } },
    });
    return { ...work, ids: work.chapters.map(({ id }) => id) };
  }

  it("kapalıyken bölüm hemen yayımlanır", async () => {
    const newbie = await createUser("yeni_yazar");
    const work = await draftWork(newbie);
    expect(
      (
        await setChapterStatus(newbie.id, work.ids[0] ?? "", {
          status: "PUBLISHED",
        })
      ).status,
    ).toBeUndefined();
    expect(await getPublicWork(work.slug)).not.toBeNull();
  });

  it("açıkken yeni yazarın ilk bölümü onaya gider; onayla yayımlanır, sonrakiler beklemez", async () => {
    await saveSettings(admin.id, { firstChapterReview: true });
    const newbie = await createUser("yeni_yazar");
    const work = await draftWork(newbie);
    const [first = "", second = ""] = work.ids;
    const result = await setChapterStatus(newbie.id, first, {
      status: "SCHEDULED",
      publishAt: new Date(now.getTime() + 86_400_000),
    });
    expect(result).toEqual({ error: null, status: "PENDING_REVIEW" });
    expect(await getPublicWork(work.slug)).toBeNull();
    expect((await listPendingChapters()).map(({ id }) => id)).toEqual([first]);
    expect((await getPendingChapter(first))?.content.content).toHaveLength(1);

    // Yazar kendi bölümüne karar veremez; moderatör onaylar.
    expect((await reviewChapter(newbie, first, true, "")).error?.status).toBe(
      403,
    );
    expect((await reviewChapter(mod, first, true, "Güzel")).error).toBeNull();
    expect((await reviewChapter(mod, first, true, "Güzel")).error?.status).toBe(
      404,
    );
    expect(await getPublicWork(work.slug)).not.toBeNull();
    expect((await listNotifications(newbie)).items[0]?.text).toBe(
      "Bölümün onaylandı ve yayımlandı",
    );
    expect(
      (await setChapterStatus(newbie.id, second, { status: "PUBLISHED" }))
        .status,
    ).toBeUndefined();
  });

  it("onaylanmayan bölüm taslağa döner, ekip ve deneyimli yazar onaya girmez", async () => {
    await saveSettings(admin.id, { firstChapterReview: true });
    const newbie = await createUser("yeni_yazar");
    const work = await draftWork(newbie);
    await setChapterStatus(newbie.id, work.ids[0] ?? "", {
      status: "PUBLISHED",
    });
    await reviewChapter(mod, work.ids[0] ?? "", false, "Yaş sınıfı yanlış.");
    expect(
      await db.chapter.findUniqueOrThrow({ where: { id: work.ids[0] } }),
    ).toMatchObject({ status: "DRAFT", publishedAt: null });
    expect((await listOwnDecisions(newbie.id))[0]).toMatchObject({
      kind: "CHAPTER_DECLINED",
      note: "Yaş sınıfı yanlış.",
      canAppeal: false,
    });

    const staffWork = await draftWork(mod);
    expect(
      (
        await setChapterStatus(mod.id, staffWork.ids[0] ?? "", {
          status: "PUBLISHED",
        })
      ).status,
    ).toBeUndefined();
    // Daha önce bölüm yayımlamış yazar.
    await publishedWork();
    const veteranWork = await draftWork(author);
    expect(
      (
        await setChapterStatus(author.id, veteranWork.ids[0] ?? "", {
          status: "PUBLISHED",
        })
      ).status,
    ).toBeUndefined();
  });
});

describe("çocuk istismarı şikâyeti", () => {
  const minor = { reason: "SEXUAL_MINOR" as const, details: "" };

  it("içerik hemen gizlenir, sahibine haber gitmez; ret geri getirir", async () => {
    const work = await publishedWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, minor);
    expect(await getPublicWork(work.slug)).toBeNull();
    expect(await countUnread(author)).toBe(0);
    expect(await listOwnDecisions(author.id)).toEqual([]);
    const auto = await db.moderationAction.findFirstOrThrow();
    expect(auto).toMatchObject({ kind: "AUTO_HIDDEN", moderatorId: null });

    await decide(mod, target, {
      kind: "REJECT",
      note: "Yetişkin karakterler.",
    });
    expect(await getPublicWork(work.slug)).not.toBeNull();
  });

  it("kaldırma kararında gizli kalır", async () => {
    const work = await publishedWork();
    const target = { type: "WORK" as const, id: work.id };
    await report(ali, target, minor);
    await decide(mod, target, { kind: "REMOVE", note: "Kurala aykırı." });
    expect(await getPublicWork(work.slug)).toBeNull();
  });

  it("yeni veya doğrulanmamış hesabın şikâyeti gizlemez, günde en fazla 3 gizler", async () => {
    const fresh = await createUser("yeni_1", "READER", now);
    const first = await publishedWork("A");
    await report(fresh, { type: "WORK", id: first.id }, minor);
    expect(await getPublicWork(first.slug)).not.toBeNull();
    // Kuyrukta yine en üstte.
    expect((await listQueue())[0]?.id).toBe(first.id);

    const hidden = [];
    for (let i = 0; i < 4; i++) {
      const work = await publishedWork(`B${i}`);
      await report(ali, { type: "WORK", id: work.id }, minor);
      hidden.push((await getPublicWork(work.slug)) === null);
    }
    expect(hidden).toEqual([true, true, true, false]);
  });
});
