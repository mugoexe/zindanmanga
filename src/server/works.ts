import { randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { ReportTarget, Role, WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { countChapters } from "@/server/chapter-counts";
import { purgeWorkPages } from "@/server/cdn";
import { COVER_SIZE } from "@/lib/images";
import { log } from "@/lib/log";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { slugify } from "@/lib/slug";
import type { WorkInput } from "@/lib/validators/work";
import { discardImage, storeImage } from "@/server/images";
import { BLOCKED, checkTexts, flagForReview } from "@/server/content-filter";
import { refreshListings } from "@/server/listings";
import { failure, success, type ActionResult } from "@/server/result";

// Yazarın kendi eserleri. Her sorguda sahiplik koşulu (own) vardır.

const PAGE_SIZE = 20;
const NOT_FOUND = failure(404, "NOT_FOUND");

const own = (userId: string, workId: string) => ({
  id: workId,
  authorId: userId,
  deletedAt: null,
});

export function listGenres() {
  return db.genre.findMany({ orderBy: { order: "asc" } });
}

export async function listOwnWorks(userId: string, cursor?: string) {
  const works = await db.work.findMany({
    where: { authorId: userId, deletedAt: null },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      title: true,
      coverKey: true,
      status: true,
      genre: { select: { name: true } },
    },
  });
  const page = works.slice(0, PAGE_SIZE);
  const counts = await countChapters(
    page.map(({ id }) => id),
    { deletedAt: null },
  );
  const items = page.map((work) => ({
    ...work,
    _count: { chapters: counts.get(work.id) ?? 0 },
  }));
  return {
    items,
    nextCursor: works.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

export function getOwnWork(userId: string, workId: string) {
  return db.work.findFirst({
    where: own(userId, workId),
    include: {
      tags: {
        orderBy: { position: "asc" },
        select: { tag: { select: { name: true } } },
      },
    },
  });
}

async function connectTags(names: string[]) {
  const tags = names.map((name) => ({ slug: slugify(name), name }));
  await db.tag.createMany({ data: tags, skipDuplicates: true });
  const saved = await db.tag.findMany({
    where: { slug: { in: tags.map(({ slug }) => slug) } },
    select: { id: true, slug: true },
  });
  const idBySlug = new Map(saved.map(({ id, slug }) => [slug, id]));
  return tags.flatMap(({ slug }, position) => {
    const tagId = idBySlug.get(slug);
    return tagId ? [{ tagId, position }] : [];
  });
}

/** Başlıktan boş bir adres üretir. Doluysa sonuna kısa bir ek gelir. */
async function availableSlug(title: string): Promise<string> {
  const base = slugify(title) || "eser";
  const taken = await db.work.findUnique({
    where: { slug: base },
    select: { id: true },
  });
  return taken ? `${base}-${randomBytes(4).toString("hex")}` : base;
}

function toData({
  title,
  synopsis,
  genre,
  ageRating,
  stage,
  warnings,
}: WorkInput) {
  return {
    title,
    synopsis,
    genreSlug: genre,
    ageRating,
    stage,
    warnings: [...new Set(warnings)],
  };
}

const isCode = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** Adres aynı anda başkasınca alınırsa yeni adresle bir kez daha dener. */
async function withFreshSlug<T>(
  title: string,
  write: (slug: string) => Promise<T>,
): Promise<T> {
  try {
    return await write(await availableSlug(title));
  } catch (error) {
    if (!isCode(error, "P2002")) throw error;
    return write(await availableSlug(title));
  }
}

const screenWork = (input: WorkInput) =>
  checkTexts([input.title, input.synopsis, ...input.tags]);

const flagWork = (ownerId: string, id: string, input: WorkInput) =>
  flagForReview({
    type: ReportTarget.WORK,
    id,
    ownerId,
    snapshot: `${input.title}\n\n${input.synopsis}\n\n${input.tags.join(", ")}`,
    path: "",
  });

export async function createWork(
  user: { id: string; username: string | null },
  input: WorkInput & { type?: WorkType },
): Promise<ActionResult & { workId?: string }> {
  if (!user.username) return failure(409, "USERNAME_REQUIRED");
  const screened = await screenWork(input);
  if (screened === "BLOCK") return BLOCKED;
  const limit = { window: 24 * 60 * 60, max: 20 };
  if (!(await consumeRateLimit(`work:${user.id}`, limit)).allowed) {
    return failure(429);
  }

  const tags = await connectTags(input.tags);
  try {
    const work = await withFreshSlug(input.title, (slug) =>
      db.$transaction(async (tx) => {
        // İlk eserini açan okur yazar olur, diğer roller değişmez.
        await tx.user.updateMany({
          where: { id: user.id, role: Role.READER },
          data: { role: Role.AUTHOR },
        });
        return tx.work.create({
          data: {
            ...toData(input),
            type: input.type ?? WorkType.NOVEL,
            slug,
            authorId: user.id,
            originalConfirmedAt: new Date(),
            tags: { createMany: { data: tags } },
          },
          select: { id: true },
        });
      }),
    );
    if (screened === "REVIEW") await flagWork(user.id, work.id, input);
    return { error: null, workId: work.id };
  } catch (error) {
    // Listede olmayan tür.
    if (isCode(error, "P2003")) return failure(400, "INVALID_INPUT");
    throw error;
  }
}

export async function updateWork(
  userId: string,
  workId: string,
  input: WorkInput,
): Promise<ActionResult> {
  const current = await db.work.findFirst({
    where: own(userId, workId),
    select: { title: true, slug: true, publishedAt: true },
  });
  if (!current) return NOT_FOUND;
  const screened = await screenWork(input);
  if (screened === "BLOCK") return BLOCKED;

  const tags = await connectTags(input.tags);
  const write = (slug: string) =>
    db.$transaction([
      db.workTag.deleteMany({ where: { workId } }),
      db.work.update({
        where: own(userId, workId),
        data: { ...toData(input), slug, tags: { createMany: { data: tags } } },
      }),
    ]);
  // Yayımlanmış eserin adresi değişmez, paylaşılan bağlantılar bozulmasın.
  const keepSlug = current.publishedAt || current.title === input.title;
  try {
    await (keepSlug ? write(current.slug) : withFreshSlug(input.title, write));
    await refreshListings([workId]);
    if (screened === "REVIEW") await flagWork(userId, workId, input);
    return success;
  } catch (error) {
    if (isCode(error, "P2003")) return failure(400, "INVALID_INPUT");
    if (isCode(error, "P2025")) return NOT_FOUND;
    throw error;
  }
}

/** Yumuşak silme: eser her yerden kaybolur, veritabanında kalır. */
export async function deleteWork(
  userId: string,
  workId: string,
): Promise<ActionResult> {
  const { count } = await db.work.updateMany({
    where: own(userId, workId),
    data: { deletedAt: new Date() },
  });
  if (!count) return NOT_FOUND;
  await purgeWorkPages([workId]);
  log.info("work.deleted", { userId, workId });
  return success;
}

async function replaceCover(
  userId: string,
  workId: string,
  coverKey: string | null,
): Promise<ActionResult> {
  const previous = await db.work.findFirst({
    where: own(userId, workId),
    select: { coverKey: true },
  });
  const { count } = await db.work.updateMany({
    where: own(userId, workId),
    data: { coverKey },
  });
  if (!count) return NOT_FOUND;
  if (previous?.coverKey) await discardImage("covers", previous.coverKey);
  return success;
}

export async function setCover(
  userId: string,
  workId: string,
  file: File,
): Promise<ActionResult> {
  // Başkasının eseri için dosya hiç işlenmesin.
  const owned = await db.work.count({ where: own(userId, workId) });
  if (!owned) return NOT_FOUND;

  const { name, error } = await storeImage("covers", userId, file, COVER_SIZE);
  if (!name) return { error };
  const result = await replaceCover(userId, workId, name);
  if (result.error) await discardImage("covers", name);
  return result;
}

export function removeCover(
  userId: string,
  workId: string,
): Promise<ActionResult> {
  return replaceCover(userId, workId, null);
}
