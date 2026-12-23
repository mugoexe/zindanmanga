import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { PromoPlacement } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format-date";
import type { PromoInput } from "@/lib/validators/admin";
import { failure, success, type ActionResult } from "@/server/result";

export const PROMO_TAG = "promos";
const MAX_ACTIVE = 20;

/** Bir yerdeki etkin kartlar. Herkese aynı liste: kişiye özel değil. */
export async function getActivePromos(placement: PromoPlacement) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag(PROMO_TAG);
  return db.promo.findMany({
    where: { placement, endedAt: null },
    orderBy: { id: "asc" },
    take: MAX_ACTIVE,
    select: { id: true, title: true, body: true, href: true },
  });
}

export async function listPromos() {
  const rows = await db.promo.findMany({
    orderBy: { id: "desc" },
    take: 40,
    select: {
      id: true,
      title: true,
      body: true,
      href: true,
      placement: true,
      createdAt: true,
      endedAt: true,
      createdBy: { select: { name: true } },
    },
  });
  return rows.map(({ createdAt, endedAt, ...rest }) => ({
    ...rest,
    isActive: endedAt === null,
    date: formatDateTime(createdAt),
  }));
}

function expirePromos(): void {
  revalidateTag(PROMO_TAG, { expire: 0 });
}

export async function createPromo(
  admin: { id: string },
  input: PromoInput,
): Promise<ActionResult> {
  const { id } = await db.promo.create({
    data: { ...input, createdById: admin.id },
    select: { id: true },
  });
  await recordAudit(admin.id, "PROMO_CREATED", "PROMO", id, input);
  expirePromos();
  return success;
}

export async function endPromo(
  admin: { id: string },
  id: string,
): Promise<ActionResult> {
  const { count } = await db.promo.updateMany({
    where: { id, endedAt: null },
    data: { endedAt: new Date() },
  });
  if (!count) return failure(404, "NOT_FOUND");
  await recordAudit(admin.id, "PROMO_ENDED", "PROMO", id);
  expirePromos();
  return success;
}
