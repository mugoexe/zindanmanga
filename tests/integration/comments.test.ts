import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgeRating, WorkStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import type { CommentTarget } from "@/lib/validators/comment";
import {
  addComment,
  countComments,
  deleteComment,
  editComment,
  getThread,
  listComments,
  setCommentLike,
} from "@/server/comments";
import { resetDatabase } from "./reset";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => null }));

const now = new Date();

async function createUser(username: string) {
  const { id } = await db.user.create({
    data: { name: username, email: `${username}@example.com`, username },
  });
  return { id, username, adultConfirmedAt: null as Date | null };
}
type TestUser = Awaited<ReturnType<typeof createUser>>;

async function createWork({
  status = "PUBLISHED" as WorkStatus,
  ageRating = "GENERAL" as AgeRating,
} = {}) {
  const work = await db.work.create({
    data: {
      authorId: author.id,
      title: "Eser",
      slug: `eser-${randomUUID()}`,
      synopsis: "",
      genreSlug: "dram",
      ageRating,
      status,
      originalConfirmedAt: now,
      publishedAt: now,
      chapters: {
        create: [
          { number: 1, title: "", status: "PUBLISHED", publishedAt: now },
          { number: 2, title: "", status: "DRAFT" },
        ],
      },
    },
    include: { chapters: { orderBy: { number: "asc" } } },
  });
  const [chapter, draft] = work.chapters.map(({ id }) => id);
  return {
    place: { workId: work.id, chapterId: null, authorId: author.id },
    id: work.id,
    chapter: chapter ?? "",
    draft: draft ?? "",
  };
}

let author: TestUser;
let ali: TestUser;
let veli: TestUser;

const on = (kind: CommentTarget["kind"], id: string) => ({ kind, id });
const text = (body: string, isSpoiler = false) => ({ body, isSpoiler });

/** Yorumu ekler, kimliğini döndürür. Hız sınırını her seferinde sıfırlar. */
async function write(user: TestUser, target: CommentTarget, body = "Güzel") {
  await redis.flushdb();
  expect(await addComment(user, target, text(body))).toEqual({ error: null });
  const last = await db.comment.findFirstOrThrow({
    where: { userId: user.id },
    orderBy: { id: "desc" },
  });
  return last.id;
}

const status = async (result: Promise<{ error: { status: number } | null }>) =>
  (await result).error?.status ?? 200;

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  author = await createUser("yazar");
  ali = await createUser("ali_1");
  veli = await createUser("veli_1");
});

afterAll(async () => {
  await resetDatabase();
  await db.$disconnect();
  redis.disconnect();
});

describe("yorum yazma", () => {
  it("eser ve bölüm yorumlarını ayrı tutar, yanıt yerini ana yorumdan alır", async () => {
    const work = await createWork();
    const root = await write(ali, on("work", work.id), "Esere");
    const inChapter = await write(ali, on("chapter", work.chapter), "Bölüme");
    await write(author, on("comment", inChapter), "Sağ ol");

    const onWork = await listComments(work.place, ali.id);
    expect(onWork.items).toHaveLength(1);
    expect(onWork.items[0]?.comment).toMatchObject({
      id: root,
      body: "Esere",
      isMine: true,
      isWorkAuthor: false,
    });
    const onChapter = await listComments({
      ...work.place,
      chapterId: work.chapter,
    });
    expect(onChapter.items[0]).toMatchObject({
      comment: { body: "Bölüme", isMine: false },
      replyCount: 1,
      replies: [{ body: "Sağ ol", isWorkAuthor: true }],
    });
  });

  it("göremediği yere, yanıta ve silinmiş yoruma yazdırmaz", async () => {
    const open = await createWork();
    const hidden = await createWork({ status: "DRAFT" });
    const adult = await createWork({ ageRating: "AGE_18" });
    const root = await write(ali, on("work", open.id));
    const reply = await write(veli, on("comment", root));
    await deleteComment(ali.id, root);

    for (const target of [
      on("work", hidden.id),
      on("work", adult.id),
      on("chapter", open.draft),
      on("chapter", adult.chapter),
      on("comment", reply),
      on("comment", root),
      on("comment", randomUUID()),
    ]) {
      await redis.flushdb();
      expect(await status(addComment(veli, target, text("Selam")))).toBe(404);
    }
    const grown = { ...veli, adultConfirmedAt: now };
    expect(
      await status(addComment(grown, on("work", adult.id), text("Selam"))),
    ).toBe(200);
  });

  it("kullanıcı adı ister, hızı ve uzun metnin tekrarını sınırlar", async () => {
    const { id } = await createWork();
    const target = on("work", id);
    const nameless = { ...ali, username: null };
    expect(await status(addComment(nameless, target, text("a")))).toBe(409);

    const long = "Kanalıma da bakın, çok güzel videolar var";
    await write(ali, target, long);
    expect(
      (await addComment(ali, target, text(`${long.toUpperCase()}!!`))).error,
    ).toEqual({ status: 409, code: "COMMENT_REPEATED" });
    // Başkası aynı cümleyi kurabilir.
    await write(veli, target, long);

    await redis.flushdb();
    const results = [];
    for (let i = 0; i < 7; i++) {
      results.push(await status(addComment(ali, target, text("Evet"))));
    }
    expect(results).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

describe("düzenleme ve silme", () => {
  it("yalnızca kendi yorumunda çalışır", async () => {
    const work = await createWork();
    const id = await write(ali, on("work", work.id), "İlk");
    expect(await status(editComment(veli, id, text("Değişti")))).toBe(404);
    expect(await status(deleteComment(veli.id, id))).toBe(404);
    // Eserin yazarı da okurun yorumuna dokunamaz.
    expect(await status(deleteComment(author.id, id))).toBe(404);

    expect(await status(editComment(ali, id, text("Son", true)))).toBe(200);
    const { items } = await listComments(work.place);
    expect(items[0]?.comment).toMatchObject({
      body: "Son",
      isSpoiler: true,
      isEdited: true,
    });
  });

  it("yanıtsız yorumu tamamen, yanıtlıyı metnini boşaltarak siler", async () => {
    const work = await createWork();
    const alone = await write(ali, on("work", work.id), "Tek");
    await deleteComment(ali.id, alone);
    expect(await db.comment.count()).toBe(0);

    const root = await write(ali, on("work", work.id), "Gizli söz");
    const reply = await write(veli, on("comment", root), "Yanıt");
    await setCommentLike(veli, root, true);
    await deleteComment(ali.id, root);
    expect(
      await db.comment.findUnique({
        where: { id: root },
        select: { body: true, _count: { select: { reactions: true } } },
      }),
    ).toEqual({ body: "", _count: { reactions: 0 } });
    const { items } = await listComments(work.place);
    expect(items[0]?.comment).toEqual({ id: root, isGone: true });
    expect(items[0]?.replies).toHaveLength(1);
    expect(await countComments(work.place)).toBe(1);

    // Son yanıt da gidince silinmiş ana yorumun yeri kapanır.
    await deleteComment(veli.id, reply);
    expect(await db.comment.count()).toBe(0);
  });

  it("silme ile yanıt aynı anda gelirse yanıt kaybolmaz", async () => {
    const work = await createWork();
    for (let i = 0; i < 10; i++) {
      const root = await write(ali, on("work", work.id), `Kök ${i}`);
      const [, added] = await Promise.allSettled([
        deleteComment(ali.id, root),
        addComment(veli, on("comment", root), text("Yanıt")),
      ]);
      const replies = await db.comment.count({ where: { parentId: root } });
      const isAdded = added.status === "fulfilled" && !added.value.error;
      expect(replies).toBe(isAdded ? 1 : 0);
    }
  });

  it("hesabı kapanan kişinin yorumu görünmez", async () => {
    const work = await createWork();
    const root = await write(ali, on("work", work.id), "Kök");
    await write(veli, on("comment", root), "Yanıt");
    await write(ali, on("work", work.id), "Yanıtsız");
    await db.user.update({
      where: { id: ali.id },
      data: { status: "SUSPENDED" },
    });
    const { items } = await listComments(work.place);
    expect(items.map(({ comment }) => comment)).toEqual([
      { id: root, isGone: true },
    ]);
    expect(await countComments(work.place)).toBe(1);
  });

  it("eser silinince yorumları da gider", async () => {
    const work = await createWork();
    const root = await write(ali, on("chapter", work.chapter));
    await write(veli, on("comment", root));
    await db.work.delete({ where: { id: work.id } });
    expect(await db.comment.count()).toBe(0);
  });
});

describe("beğeni", () => {
  it("kişi başına bir kez sayılır, kendi yorumu beğenilmez", async () => {
    const work = await createWork();
    const id = await write(ali, on("work", work.id));
    await Promise.all([1, 2, 3].map(() => setCommentLike(veli, id, true)));
    expect(await status(setCommentLike(ali, id, true))).toBe(404);
    const read = async () =>
      (await listComments(work.place, veli.id)).items[0]?.comment;
    expect(await read()).toMatchObject({ likes: 1, isLiked: true });
    await setCommentLike(veli, id, false);
    expect(await read()).toMatchObject({ likes: 0, isLiked: false });
  });
});

describe("sayfalama", () => {
  it("yeniden eskiye gider, son 3 yanıtı gösterir, hepsi ayrı açılır", async () => {
    const work = await createWork();
    const seed = (parentId: string | null, count: number) =>
      db.comment.createManyAndReturn({
        data: Array.from({ length: count }, (_, i) => ({
          workId: work.id,
          userId: ali.id,
          parentId,
          body: `${i}`,
        })),
        select: { id: true },
      });
    const roots = await seed(null, 22);
    const last = roots.at(-1)?.id ?? "";
    await seed(last, 52);
    await seed(roots.at(-2)?.id ?? "", 5);

    const first = await listComments(work.place);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ replyCount: 52 });
    expect(bodies(first.items[0]?.replies)).toEqual(["49", "50", "51"]);
    expect(bodies(first.items[1]?.replies)).toEqual(["2", "3", "4"]);
    const second = await listComments(work.place, undefined, first.next);
    expect(bodies(second.items.map(({ comment }) => comment))).toEqual([
      "1",
      "0",
    ]);
    expect(second.next).toBeUndefined();

    const thread = await getThread(work.place, last);
    expect(thread?.replies).toHaveLength(50);
    const rest = await getThread(work.place, last, undefined, thread?.next);
    expect(bodies(rest?.replies)).toEqual(["50", "51"]);
    // Başka yerin yorumu bu sayfada açılmaz.
    const other = await createWork();
    expect(await getThread(other.place, last)).toBeNull();
  });
});

function bodies(comments: { isGone: boolean; body?: string }[] = []) {
  return comments.map(({ body }) => body);
}
