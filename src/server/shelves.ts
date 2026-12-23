import { recordAudit } from "@/lib/audit";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { AgeRating, WorkStage, WorkType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { turkeyDate } from "@/lib/format-date";
import { log } from "@/lib/log";
import { listedFields, toListedWork } from "@/server/explore";
import { listContinue } from "@/server/library";
import { publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";
import { expireShelves, SHELVES_TAG } from "@/server/work-cache";

const SIZE = 12;
/** Bundan az eserle sıralama rafı anlamsız kalır, gösterilmez. */
const MIN_RANKED = 3;
const CONTINUE_SIZE = 8;
const WEEK = 7 * 24 * 60 * 60 * 1000;
/** Ana sayfada kendi rafı olan görsel biçimler. */
export const VISUAL_TYPES = [
  WorkType.WEBTOON,
  WorkType.MANHUA,
  WorkType.MANGA,
] as const;
export type VisualType = (typeof VISUAL_TYPES)[number];

// Ana sayfa ortak ekranda da açılır: 18 yaş ve üstü eser, yaşını onaylayana
// bile burada gösterilmez.
const shelfWork: Prisma.WorkWhereInput = {
  ...publicWorkFilter,
  ageRating: { not: AgeRating.AGE_18 },
};

async function findWorks(
  where: Prisma.WorkListingWhereInput,
  orderBy: Prisma.WorkListingOrderByWithRelationInput[],
  take = SIZE,
) {
  const rows = await db.workListing.findMany({
    where: { AND: [{ work: shelfWork }, where] },
    orderBy,
    take,
    select: listedFields,
  });
  return rows.map(toListedWork);
}

async function findPopular() {
  const since = new Date(turkeyDate(new Date(Date.now() - WEEK)));
  const top = await db.workViewDay.groupBy({
    by: ["workId"],
    where: { day: { gt: since }, work: shelfWork },
    _sum: { count: true },
    orderBy: [{ _sum: { count: "desc" } }, { workId: "desc" }],
    take: SIZE,
  });
  const works = await findWorks(
    { workId: { in: top.map(({ workId }) => workId) } },
    [],
  );
  const byId = new Map(works.map((work) => [work.id, work]));
  return top.flatMap(({ workId }) => byId.get(workId) ?? []);
}

/** Herkeste aynı olan raflar. Eser değişince veya birkaç dakikada tazelenir. */
export async function getShelves() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag(SHELVES_TAG);

  const newestFirst: Prisma.WorkListingOrderByWithRelationInput[] = [
    { publishedAt: "desc" },
    { workId: "desc" },
  ];
  const [picks, popular, newest, completed, visual] = await Promise.all([
    findWorks({ work: { editorPick: { isNot: null } } }, [
      { work: { editorPick: { createdAt: "desc" } } },
      { workId: "desc" },
    ]),
    findPopular(),
    findWorks({}, newestFirst),
    findWorks({ work: { stage: WorkStage.COMPLETED } }, [
      { popularity: "desc" },
      { publishedAt: "desc" },
      { workId: "desc" },
    ]),
    // Üç biçim tek sorguda: en yeni görsel eserler biçimlerine paylaştırılır.
    findWorks(
      { work: { type: { in: [...VISUAL_TYPES] } } },
      newestFirst,
      SIZE * VISUAL_TYPES.length,
    ),
  ]);
  const ranked = <T>(works: T[]) => (works.length < MIN_RANKED ? [] : works);
  return {
    picks,
    popular: ranked(popular),
    newest,
    completed: ranked(completed),
    // Az eserli biçim rafı "Yeni eserler"i tekrar eder, gösterilmez.
    visual: VISUAL_TYPES.map((type) => ({
      type,
      works: ranked(visual.filter((work) => work.type === type).slice(0, SIZE)),
    })),
  };
}

/** Yarım kalan eserler. Okunacak bölümü kalmayan görünmez. */
export async function getContinueShelf(userId: string) {
  const { items } = await listContinue({ id: userId, adultConfirmedAt: null });
  return items
    .flatMap((item) => {
      if (!item.isAvailable || !item.progress?.chapterId) return [];
      const { number, percent, upcoming, chapterId } = item.progress;
      if (percent >= 100 && upcoming === 0) return [];
      const { id, slug, title, coverKey } = item;
      return [{ id, slug, title, coverKey, number, percent, chapterId }];
    })
    .slice(0, CONTINUE_SIZE);
}

export async function isEditorPick(workId: string): Promise<boolean> {
  return (await db.editorPick.count({ where: { workId } })) > 0;
}

/** Yetkiyi çağıran denetler (requireRole). */
export async function setEditorPick(
  editorId: string,
  workId: string,
  isPicked: boolean,
): Promise<ActionResult> {
  if (isPicked) {
    const work = await db.work.count({ where: { id: workId, ...shelfWork } });
    if (!work) return failure(404, "NOT_FOUND");
    await db.editorPick.createMany({
      data: [{ workId, editorId }],
      skipDuplicates: true,
    });
  } else {
    await db.editorPick.deleteMany({ where: { workId } });
  }
  log.info("editor_pick.changed", { editorId, workId, isPicked });
  await recordAudit(
    editorId,
    isPicked ? "EDITOR_PICK_ADDED" : "EDITOR_PICK_REMOVED",
    "WORK",
    workId,
  );
  expireShelves();
  return success;
}
