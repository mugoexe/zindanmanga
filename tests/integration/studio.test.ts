import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import type { WorkInput } from "@/lib/validators/work";
import {
  createWork,
  deleteWork,
  getOwnWork,
  listOwnWorks,
  removeCover,
  setCover,
  updateWork,
} from "@/server/works";
import { resetDatabase } from "./reset";

const stored = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/storage", () => ({
  putObject: async (key: string) => void stored.add(key),
  deleteObject: async (key: string) => void stored.delete(key),
}));

const input: WorkInput = {
  title: "Işık Kulesi",
  genre: "fantastik",
  synopsis: "Özet",
  tags: ["kış", "deniz"],
  ageRating: "GENERAL",
  stage: "ONGOING",
  warnings: ["VIOLENCE"],
};

const createUser = (username: string, role: Role = "READER") =>
  db.user.create({
    data: { name: "A", email: `${username}@example.com`, username, role },
  });

async function open(user: { id: string; username: string | null }) {
  const { workId } = await createWork(user, input);
  if (!workId) throw new Error("Eser oluşmadı.");
  return workId;
}

async function png(): Promise<File> {
  const data = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  return new File([new Uint8Array(data)], "a.png");
}

beforeEach(async () => {
  await resetDatabase();
  await redis.flushdb();
  stored.clear();
});

afterAll(async () => {
  await resetDatabase();
  await redis.quit();
  await db.$disconnect();
});

describe("eser oluşturma", () => {
  it("biçimi kaydeder, verilmezse novel açar", async () => {
    const user = await createUser("okur");
    const { workId } = await createWork(user, {
      ...input,
      title: "Şerit",
      type: "WEBTOON",
    });
    const type = async (id: string | undefined) =>
      (await db.work.findUniqueOrThrow({ where: { id } })).type;
    expect(await type(workId)).toBe("WEBTOON");
    expect(await type(await open(user))).toBe("NOVEL");
  });

  it("taslak açar, onayı kaydeder, okuru yazar yapar", async () => {
    const user = await createUser("okur");
    const work = await getOwnWork(user.id, await open(user));
    expect(work).toMatchObject({ slug: "isik-kulesi", status: "DRAFT" });
    expect(work?.originalConfirmedAt).not.toBeNull();
    expect(work?.tags.map(({ tag }) => tag.name)).toEqual(["kış", "deniz"]);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: user.id } })).role,
    ).toBe("AUTHOR");
  });

  it("daha yetkili rolü düşürmez", async () => {
    const user = await createUser("mod", "MODERATOR");
    await open(user);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: user.id } })).role,
    ).toBe("MODERATOR");
  });

  it("aynı adlı eserler aynı anda açılınca da ayrı adres alır", async () => {
    const user = await createUser("okur");
    await Promise.all([open(user), open(user)]);
    const slugs = await db.work.findMany({ select: { slug: true } });
    expect(new Set(slugs.map(({ slug }) => slug)).size).toBe(2);
  });

  it("adres üretilemeyen adı, kullanıcı adı olmayanı ve yok türü ele alır", async () => {
    const user = await createUser("okur");
    const { workId } = await createWork(user, { ...input, title: "魔王" });
    expect((await getOwnWork(user.id, workId ?? ""))?.slug).toBe("eser");
    expect(
      (await createWork({ id: user.id, username: null }, input)).error?.code,
    ).toBe("USERNAME_REQUIRED");
    expect(
      (await createWork(user, { ...input, genre: "yok" })).error?.code,
    ).toBe("INVALID_INPUT");
  });
});

describe("sahiplik", () => {
  it("başkasının eserini göremez, değiştiremez, silemez", async () => {
    const [owner, other] = [await createUser("a_a"), await createUser("b_b")];
    const id = await open(owner);

    expect(await getOwnWork(other.id, id)).toBeNull();
    expect((await listOwnWorks(other.id)).items).toEqual([]);
    const results = [
      await updateWork(other.id, id, { ...input, title: "Çalındı" }),
      await setCover(other.id, id, await png()),
      await removeCover(other.id, id),
      await deleteWork(other.id, id),
    ];
    for (const { error } of results) expect(error?.code).toBe("NOT_FOUND");
    expect(stored.size).toBe(0);
    expect(await getOwnWork(owner.id, id)).toMatchObject({
      title: input.title,
      deletedAt: null,
    });
  });
});

describe("düzenleme ve silme", () => {
  it("taslakta adres ada uyar, yayından sonra değişmez", async () => {
    const user = await createUser("okur");
    const id = await open(user);
    await updateWork(user.id, id, {
      ...input,
      title: "Fener",
      tags: ["deniz"],
    });
    const work = await getOwnWork(user.id, id);
    expect(work?.slug).toBe("fener");
    expect(work?.tags.map(({ tag }) => tag.name)).toEqual(["deniz"]);

    await db.work.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    await updateWork(user.id, id, { ...input, title: "Başka" });
    expect(await getOwnWork(user.id, id)).toMatchObject({
      title: "Başka",
      slug: "fener",
    });
  });

  it("silinen eser gizlenir ama veritabanında kalır", async () => {
    const user = await createUser("okur");
    const id = await open(user);
    expect((await deleteWork(user.id, id)).error).toBeNull();
    expect((await listOwnWorks(user.id)).items).toEqual([]);
    expect((await updateWork(user.id, id, input)).error?.code).toBe(
      "NOT_FOUND",
    );
    expect(await db.work.count()).toBe(1);
  });

  it("liste sayfalanır", async () => {
    const user = await createUser("okur");
    await db.work.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        authorId: user.id,
        title: `E${i}`,
        slug: `e${i}`,
        synopsis: "",
        genreSlug: "dram",
        ageRating: "GENERAL" as const,
      })),
    });
    const first = await listOwnWorks(user.id);
    const second = await listOwnWorks(user.id, first.nextCursor);
    expect([first.items.length, second.items.length]).toEqual([20, 5]);
    expect(second.nextCursor).toBeUndefined();
    const ids = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(ids).size).toBe(25);
  });
});

describe("kapak", () => {
  it("yenisi gelince eskisi silinir, sahte dosya saklanmaz", async () => {
    const user = await createUser("okur");
    const id = await open(user);
    expect((await setCover(user.id, id, await png())).error).toBeNull();
    expect((await setCover(user.id, id, await png())).error).toBeNull();
    expect(stored.size).toBe(1);

    const fake = new File(["<script>"], "a.png", { type: "image/png" });
    expect((await setCover(user.id, id, fake)).error?.code).toBe(
      "INVALID_IMAGE",
    );
    expect(stored.size).toBe(1);
    await removeCover(user.id, id);
    expect(stored.size).toBe(0);
    expect((await getOwnWork(user.id, id))?.coverKey).toBeNull();
  });
});
