import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ChapterDocument } from "@/lib/chapter-document";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import {
  createChapter,
  deleteChapter,
  getOwnChapter,
  getVersion,
  listOwnChapters,
  listVersions,
  moveChapter,
  publishDueChapters,
  restoreVersion,
  saveChapter,
  setChapterStatus,
} from "@/server/chapters";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

const doc = (text: string): ChapterDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

async function createAuthor(username: string) {
  const user = await db.user.create({
    data: { name: "A", email: `${username}@example.com`, username },
  });
  const { workId = "" } = await createWork(user, {
    title: `Eser ${username}`,
    genre: "dram",
    synopsis: "",
    tags: [],
    ageRating: "GENERAL",
    stage: "ONGOING",
    warnings: [],
  });
  return { userId: user.id, workId };
}

let userId: string;
let workId: string;

async function add(title: string, text = "bir iki"): Promise<string> {
  const content = doc(text);
  const { chapterId } = await createChapter(userId, workId, { title, content });
  if (!chapterId) throw new Error("Bölüm oluşmadı.");
  return chapterId;
}

const save = (id: string, revision: number, text: string, overwrite = false) =>
  saveChapter(userId, {
    id,
    revision,
    overwrite,
    title: "Ad",
    authorNote: "",
    content: doc(text),
  });

const order = async () =>
  (await listOwnChapters(userId, workId)).items
    .map(({ number, title }) => `${number}${title}`)
    .reverse();

const workStatus = async () =>
  (await db.work.findUniqueOrThrow({ where: { id: workId } })).status;

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  ({ userId, workId } = await createAuthor("yazar"));
});

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe("sıralama", () => {
  it("aynı anda eklenenler ayrı numara alır", async () => {
    await Promise.all(["A", "B", "C", "D"].map((title) => add(title)));
    const numbers = (await order()).map((item) => item[0]);
    expect(numbers).toEqual(["1", "2", "3", "4"]);
  });

  it("taşır, siler ve boşluk bırakmaz", async () => {
    const [a, b] = [
      await add("A"),
      await add("B"),
      await add("C"),
      await add("D"),
    ];
    await moveChapter(userId, a, "up");
    expect(await order()).toEqual(["1B", "2A", "3C", "4D"]);
    await moveChapter(userId, b, "down");
    expect(await order()).toEqual(["1B", "2A", "3C", "4D"]);
    await deleteChapter(userId, b);
    expect(await order()).toEqual(["1A", "2C", "3D"]);
    expect(await db.chapter.count()).toBe(4);
    await add("E");
    expect((await order()).at(-1)).toBe("4E");
  });
});

describe("kayıt", () => {
  it("metni, adı ve kelime sayısını yazar", async () => {
    const id = await add("");
    const result = await save(id, 1, "bir iki üç");
    expect(result).toMatchObject({ error: null, revision: 2 });
    expect(await getOwnChapter(userId, id)).toMatchObject({
      title: "Ad",
      wordCount: 3,
      revision: 2,
      content: doc("bir iki üç"),
    });
  });

  it("eski sekme yeninin üstüne yazamaz, isterse sürüm bırakarak yazar", async () => {
    const id = await add("");
    await save(id, 1, "birinci sekme");
    expect((await save(id, 1, "ikinci sekme")).error?.code).toBe("CONFLICT");
    expect((await getOwnChapter(userId, id))?.content).toEqual(
      doc("birinci sekme"),
    );
    expect((await save(id, 1, "ikinci sekme", true)).error).toBeNull();
    const versions = await listVersions(userId, id);
    const latest = await getVersion(userId, id, versions[0]?.id ?? "");
    expect(latest?.content).toEqual(doc("birinci sekme"));
  });

  it("aynı anda gelen iki kayıttan biri çakışır", async () => {
    const id = await add("");
    const results = await Promise.all([save(id, 1, "x"), save(id, 1, "y")]);
    const codes = results.map(({ error }) => error?.code ?? "OK").sort();
    expect(codes).toEqual(["CONFLICT", "OK"]);
  });
});

describe("sürümler", () => {
  it("10 dakikada bir saklar, geri yükleme geri alınabilir", async () => {
    const id = await add("", "ilk hâl");
    await save(id, 1, "ikinci hâl");
    await save(id, 2, "üçüncü hâl");
    let versions = await listVersions(userId, id);
    expect(versions).toHaveLength(1);

    await db.chapterVersion.updateMany({
      data: { createdAt: new Date(Date.now() - 11 * 60 * 1000) },
    });
    await save(id, 3, "dördüncü hâl");
    versions = await listVersions(userId, id);
    expect(versions).toHaveLength(2);

    await restoreVersion(userId, id, versions[1]?.id ?? "");
    const chapter = await getOwnChapter(userId, id);
    expect(chapter?.content).toEqual(doc("ilk hâl"));
    versions = await listVersions(userId, id);
    const newest = await getVersion(userId, id, versions[0]?.id ?? "");
    expect(newest?.content).toEqual(doc("dördüncü hâl"));
    // Açık kalmış eski sekme geri yüklenen metni ezemez.
    expect((await save(id, 4, "eski sekme")).error?.code).toBe("CONFLICT");
  });

  it("en fazla 50 sürüm tutar", async () => {
    const id = await add("");
    for (let i = 0; i < 53; i += 1) await save(id, 1, `metin ${i}`, true);
    expect(await db.chapterVersion.count()).toBe(50);
  });
});

describe("yayın", () => {
  it("ilk bölümle eser de yayına geçer, kalmayınca taslağa döner", async () => {
    const id = await add("A");
    expect(await workStatus()).toBe("DRAFT");
    await setChapterStatus(userId, id, { status: "PUBLISHED" });
    expect(await workStatus()).toBe("PUBLISHED");
    const first = await db.chapter.findUniqueOrThrow({ where: { id } });

    await setChapterStatus(userId, id, { status: "DRAFT" });
    expect(await workStatus()).toBe("DRAFT");
    await setChapterStatus(userId, id, { status: "PUBLISHED" });
    const again = await db.chapter.findUniqueOrThrow({ where: { id } });
    expect(again.publishedAt).toEqual(first.publishedAt);

    await deleteChapter(userId, id);
    expect(await workStatus()).toBe("DRAFT");
  });

  it("boş bölüm yayımlanmaz, yayındaki zamanlanmaz", async () => {
    const { chapterId = "" } = await createChapter(userId, workId);
    expect(
      (await setChapterStatus(userId, chapterId, { status: "PUBLISHED" })).error
        ?.code,
    ).toBe("CHAPTER_EMPTY");
    const id = await add("A");
    await setChapterStatus(userId, id, { status: "PUBLISHED" });
    const publishAt = new Date(Date.now() + 60_000);
    expect(
      (await setChapterStatus(userId, id, { status: "SCHEDULED", publishAt }))
        .error?.code,
    ).toBe("ALREADY_PUBLISHED");
  });

  it("yalnızca zamanı gelen, silinmemiş ve yazarı etkin bölüm yayımlanır", async () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60_000);
    const schedule = (id: string, publishAt: Date) =>
      setChapterStatus(userId, id, { status: "SCHEDULED", publishAt });
    const [due, later, deleted, cancelled] = [
      await add("A"),
      await add("B"),
      await add("C"),
      await add("D"),
    ];
    await schedule(due, past);
    await schedule(later, future);
    await schedule(deleted, past);
    await deleteChapter(userId, deleted);
    await schedule(cancelled, past);
    await setChapterStatus(userId, cancelled, { status: "DRAFT" });

    const status = { data: { status: "SUSPENDED" as const } };
    await db.user.update({ where: { id: userId }, ...status });
    expect(await publishDueChapters()).toEqual([]);
    await db.user.update({
      where: { id: userId },
      data: { status: "ACTIVE" },
    });

    // İki worker aynı anda baksa da bir kez yayımlanır.
    const results = await Promise.all([
      publishDueChapters(),
      publishDueChapters(),
    ]);
    expect(results.flat()).toEqual([workId]);
    expect(await workStatus()).toBe("PUBLISHED");
    const published = await db.chapter.findMany({
      where: { status: "PUBLISHED" },
    });
    expect(published).toMatchObject([
      { id: due, publishAt: null, publishedAt: past },
    ]);
  });
});

describe("sahiplik", () => {
  it("başkasının bölümüne hiçbir işlem yapılamaz", async () => {
    const id = await add("A");
    await save(id, 1, "yeni metin");
    const [version] = await listVersions(userId, id);
    const versionId = version?.id ?? "";
    const other = (await createAuthor("baska")).userId;

    expect(await getOwnChapter(other, id)).toBeNull();
    expect((await listOwnChapters(other, workId)).items).toEqual([]);
    expect(await listVersions(other, id)).toEqual([]);
    expect(await getVersion(other, id, versionId)).toBeNull();
    const results = [
      await createChapter(other, workId),
      await saveChapter(other, {
        id,
        revision: 2,
        overwrite: true,
        title: "Çalındı",
        authorNote: "",
        content: doc("x"),
      }),
      await setChapterStatus(other, id, { status: "PUBLISHED" }),
      await moveChapter(other, id, "up"),
      await restoreVersion(other, id, versionId),
      await deleteChapter(other, id),
    ];
    for (const { error } of results) expect(error?.code).toBe("NOT_FOUND");
    expect(await getOwnChapter(userId, id)).toMatchObject({
      title: "Ad",
      status: "DRAFT",
      content: doc("yeni metin"),
    });
  });

  it("başka bölümün sürümü geri yüklenemez", async () => {
    const [a, b] = [await add("A"), await add("B", "b metni")];
    await save(a, 1, "yeni");
    const [version] = await listVersions(userId, a);
    const result = await restoreVersion(userId, b, version?.id ?? "");
    expect(result.error?.code).toBe("NOT_FOUND");
  });
});
