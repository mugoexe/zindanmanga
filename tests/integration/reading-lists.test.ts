import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import { getActivity, setShowActivity } from "@/server/activity";
import { addTerm, forgetTerms } from "@/server/content-filter";
import { exportUserData } from "@/server/data-export";
import { report } from "@/server/moderation";
import { flushProgress } from "@/server/progress-buffer";
import { saveProgress } from "@/server/reading";
import {
  addToList,
  createList,
  deleteList,
  getList,
  listPublicLists,
  listsForWork,
  removeFromList,
  updateList,
} from "@/server/reading-lists";
import { applyRetention } from "@/server/retention";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn() }));

const now = new Date();
const DAY = 24 * 60 * 60 * 1000;
let authorId: string;

async function createUser(username: string, adult = false) {
  const { id } = await db.user.create({
    data: {
      name: username,
      email: `${username}@example.com`,
      username,
      emailVerified: true,
    },
  });
  return { id, adultConfirmedAt: adult ? now : null };
}

async function createWork(title: string, ageRating: AgeRating = "GENERAL") {
  const work = await db.work.create({
    data: {
      authorId,
      title,
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status: "PUBLISHED",
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: [
          { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
        ],
      },
    },
    include: { chapters: true },
  });
  return { id: work.id, chapterId: work.chapters[0]?.id ?? "" };
}

const input = (title: string, isPublic = false) => ({
  title,
  description: "",
  isPublic,
});

async function newList(ownerId: string, title: string, isPublic = false) {
  const result = await createList(ownerId, input(title, isPublic));
  expect(result.error).toBeNull();
  return result.id ?? "";
}

const titles = (list: Awaited<ReturnType<typeof getList>>) =>
  list?.items.map(({ title }) => title);

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  authorId = (await createUser("yazar")).id;
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("liste sahipliği", () => {
  it("başkasının listesi değiştirilemez, silinemez, ona eser eklenemez", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const work = await createWork("A");
    const listId = await newList(ali.id, "Favoriler");
    await addToList(ali, listId, work.id);

    expect((await updateList(veli.id, listId, input("Benim"))).error).toEqual({
      status: 404,
      code: "NOT_FOUND",
    });
    expect((await deleteList(veli.id, listId)).error?.status).toBe(404);
    expect((await addToList(veli, listId, work.id)).error?.status).toBe(404);
    // Çıkarma sessizce hiçbir şey yapmaz.
    await removeFromList(veli.id, listId, work.id);

    const list = await db.readingList.findUniqueOrThrow({
      where: { id: listId },
      include: { items: true },
    });
    expect(list.title).toBe("Favoriler");
    expect(list.items).toHaveLength(1);

    expect(
      (await updateList(ali.id, listId, input("Yeni ad", true))).error,
    ).toBeNull();
    await removeFromList(ali.id, listId, work.id);
    expect(await db.readingListItem.count()).toBe(0);
    expect((await deleteList(ali.id, listId)).error).toBeNull();
    expect(await db.readingList.count()).toBe(0);
  });

  it("liste ve eser sınırı aşılamaz", async () => {
    const ali = await createUser("ali_1");
    await db.readingList.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({
        ownerId: ali.id,
        title: `Liste ${i}`,
      })),
    });
    expect((await createList(ali.id, input("Fazla"))).error?.code).toBe(
      "LIST_LIMIT",
    );

    const veli = await createUser("veli");
    const listId = await newList(veli.id, "Dolu");
    for (let i = 0; i < 200; i += 50) {
      await Promise.all(
        Array.from({ length: 50 }, (_, j) => createWork(`E${i + j}`)),
      );
    }
    const filled = await db.work.findMany({ select: { id: true } });
    await db.readingListItem.createMany({
      data: filled.map(({ id }) => ({ listId, workId: id })),
    });
    const extra = await createWork("Fazladan");
    expect((await addToList(veli, listId, extra.id)).error?.code).toBe(
      "LIST_FULL",
    );
  });

  it("yasaklı sözcük geçen liste adı yazılmaz", async () => {
    const admin = await createUser("yonetici");
    forgetTerms();
    await addTerm(admin.id, "dolandırıcı", "BLOCK");
    const ali = await createUser("ali_1");
    expect(
      (await createList(ali.id, input("Dolandırıcı yazarlar"))).error?.code,
    ).toBe("BLOCKED_TERMS");
    expect(await db.readingList.count()).toBe(0);
  });
});

describe("listeyi kimin gördüğü", () => {
  it("gizli liste yalnızca sahibine açılır, açık liste herkese", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const listId = await newList(ali.id, "Gizli");
    expect(await getList(listId, ali)).not.toBeNull();
    expect(await getList(listId, veli)).toBeNull();
    expect(await getList(listId, null)).toBeNull();
    expect(await listPublicLists(ali.id)).toHaveLength(0);

    await updateList(ali.id, listId, input("Açık", true));
    expect(await getList(listId, null)).not.toBeNull();
    expect((await listPublicLists(ali.id)).map(({ title }) => title)).toEqual([
      "Açık",
    ]);
  });

  it("18 yaş eseri yaşı onaylanmamışa görünmez ve onun tarafından eklenemez", async () => {
    const adult = await createUser("yetiskin", true);
    const young = await createUser("genc");
    const general = await createWork("Genel");
    const mature = await createWork("Yetişkin", "AGE_18");
    const listId = await newList(adult.id, "Karışık", true);
    await addToList(adult, listId, general.id);
    await addToList(adult, listId, mature.id);

    expect(titles(await getList(listId, adult))?.sort()).toEqual([
      "Genel",
      "Yetişkin",
    ]);
    expect(titles(await getList(listId, young))).toEqual(["Genel"]);
    expect(titles(await getList(listId, null))).toEqual(["Genel"]);

    const own = await newList(young.id, "Benim");
    expect((await addToList(young, own, mature.id)).error?.status).toBe(404);
  });

  it("kaldırılmış eser, kapalı hesabın eseri ve kaldırılmış liste görünmez", async () => {
    const ali = await createUser("ali_1");
    const shown = await createWork("Görünen");
    const hidden = await createWork("Kaldırılan");
    const listId = await newList(ali.id, "Liste", true);
    await addToList(ali, listId, shown.id);
    await addToList(ali, listId, hidden.id);
    await db.work.update({ where: { id: hidden.id }, data: { hiddenAt: now } });
    expect(titles(await getList(listId, null))).toEqual(["Görünen"]);

    await db.user.update({
      where: { id: authorId },
      data: { status: "SUSPENDED" },
    });
    expect(titles(await getList(listId, null))).toEqual([]);

    await db.readingList.update({
      where: { id: listId },
      data: { hiddenAt: now },
    });
    expect(await getList(listId, null)).toBeNull();
    expect(await listPublicLists(ali.id)).toHaveLength(0);
    // Sahibi kaldırılan listesini görmeye devam eder.
    expect(await getList(listId, ali)).not.toBeNull();
  });

  it("eser sayfasındaki seçici yalnızca kişinin listelerini gösterir", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const work = await createWork("A");
    const first = await newList(ali.id, "Bir");
    await newList(ali.id, "İki");
    await newList(veli.id, "Veli'nin");
    await addToList(ali, first, work.id);
    const lists = await listsForWork(ali.id, work.id);
    expect(lists.map(({ title, hasWork }) => [title, hasWork]).sort()).toEqual([
      ["Bir", true],
      ["İki", false],
    ]);
  });
});

describe("liste şikâyeti", () => {
  it("açık liste şikâyet edilir, gizli liste bulunamaz", async () => {
    const [ali, veli] = [await createUser("ali_1"), await createUser("veli")];
    const open = await newList(ali.id, "Açık", true);
    const closed = await newList(ali.id, "Gizli");
    const details = { reason: "SPAM" as const, details: "" };
    expect(
      (await report(veli, { type: "LIST", id: open }, details)).error,
    ).toBeNull();
    expect(
      (await report(veli, { type: "LIST", id: closed }, details)).error?.status,
    ).toBe(404);
    const saved = await db.report.findFirstOrThrow({});
    expect(saved).toMatchObject({
      targetType: "LIST",
      targetId: open,
      ownerId: ali.id,
      path: `/liste/${open}`,
    });
  });
});

describe("okuma serisi ve etkinlik", () => {
  it("okunan gün aktarımda yazılır, seri ve rozetler hesaplanır", async () => {
    const ali = await createUser("ali_1");
    const work = await createWork("A");
    const yesterday = new Date(now.getTime() - DAY);
    await db.readingDay.createMany({
      data: [
        {
          userId: ali.id,
          day: new Date(`${yesterday.toISOString().slice(0, 10)}T00:00:00Z`),
        },
      ],
    });
    await saveProgress(ali, { chapterId: work.chapterId, position: 10 });
    await flushProgress(ali.id);
    expect(
      await db.readingDay.count({ where: { userId: ali.id } }),
    ).toBeGreaterThanOrEqual(1);

    const activity = await getActivity(ali.id, now);
    expect(activity.current).toBeGreaterThanOrEqual(1);
    expect(activity.badges).toContain("firstRead");
    expect(activity.badges).not.toContain("streak7");
  });

  it("etkinlik ayarı kapalı başlar, açılınca kaydedilir", async () => {
    const ali = await createUser("ali_1");
    expect(
      await db.profile.findUnique({ where: { userId: ali.id } }),
    ).toBeNull();
    await setShowActivity(ali.id, true);
    expect(
      (await db.profile.findUniqueOrThrow({ where: { userId: ali.id } }))
        .showActivity,
    ).toBe(true);
  });

  it("400 günden eski okuma günü silinir, liste ve günler dışa aktarılır", async () => {
    const ali = await createUser("ali_1");
    await db.readingDay.createMany({
      data: [
        { userId: ali.id, day: new Date(now.getTime() - 401 * DAY) },
        { userId: ali.id, day: new Date(now.getTime() - 10 * DAY) },
      ],
    });
    const result = await applyRetention(now);
    expect(result.readingDays).toBe(1);

    await newList(ali.id, "Dışa");
    const exported = await exportUserData(ali.id);
    expect(exported.readingDays).toHaveLength(1);
    expect(exported.readingLists.map(({ title }) => title)).toEqual(["Dışa"]);
  });
});
