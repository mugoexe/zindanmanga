import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import {
  AppealStatus,
  ReportStatus,
  Role,
  UserStatus,
  WorkStatus,
} from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format-date";
import { slugify } from "@/lib/slug";
import type { CurrentUser } from "@/lib/session";
import type { AnnouncementInput } from "@/lib/validators/admin";
import { refreshAuthorListings, refreshListings } from "@/server/listings";
import { failure, success, type ActionResult } from "@/server/result";
import { setEditorPick } from "@/server/shelves";
import { expireAuthor, expireShelves } from "@/server/work-cache";

// Yönetici işlemleri. Yetki (ADMIN, iki aşamalı giriş, IP) çağıranda
// requireStaff ile denetlenir. Her değişiklik AuditLog'a yazılır.

type Admin = Pick<CurrentUser, "id">;

const PAGE_SIZE = 20;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const FORBIDDEN = failure(403, "FORBIDDEN");
const NOT_FOUND = failure(404, "NOT_FOUND");
export const ANNOUNCEMENT_TAG = "announcement";

// ---------------------------------------------------------------- özet

export async function getDashboard(now = new Date()) {
  const since = new Date(now.getTime() - WEEK);
  const [users, newUsers, active, works, reports, appeals, recent] =
    await Promise.all([
      db.user.count({ where: { deletedAt: null } }),
      db.user.count({ where: { createdAt: { gte: since } } }),
      db.session.groupBy({
        by: ["userId"],
        where: { updatedAt: { gte: since } },
      }),
      db.work.count({
        where: {
          status: WorkStatus.PUBLISHED,
          deletedAt: null,
          hiddenAt: null,
        },
      }),
      db.report.groupBy({
        by: ["targetType", "targetId"],
        where: { status: ReportStatus.OPEN },
      }),
      db.appeal.count({ where: { status: AppealStatus.OPEN } }),
      db.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          details: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
      }),
    ]);
  return {
    users,
    newUsers,
    activeUsers: active.length,
    works,
    openReports: reports.length,
    openAppeals: appeals,
    recent: recent.map(({ createdAt, ...rest }) => ({
      ...rest,
      date: formatDateTime(createdAt),
    })),
  };
}

// ---------------------------------------------------------------- kullanıcı

/** E-posta, kullanıcı adı veya görünen adda arar. */
export async function searchUsers(query: string, before?: string) {
  const text = query.trim();
  const rows = await db.user.findMany({
    where: {
      ...(text && {
        OR: [
          { email: { contains: text, mode: "insensitive" } },
          { username: { contains: text, mode: "insensitive" } },
          { name: { contains: text, mode: "insensitive" } },
        ],
      }),
      ...(before && { id: { lt: before } }),
    },
    orderBy: { id: "desc" },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,
      twoFactorEnabled: true,
    },
  });
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    next: rows.length > PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

export async function getUserDetail(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,
      mutedUntil: true,
      twoFactorEnabled: true,
      createdAt: true,
      _count: { select: { works: true, comments: true } },
    },
  });
  if (!user) return null;
  const [actions, audits] = await Promise.all([
    db.moderationAction.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, kind: true, note: true, createdAt: true },
    }),
    db.auditLog.findMany({
      where: { targetType: "USER", targetId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        action: true,
        details: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
  ]);
  const date = <T extends { createdAt: Date }>({ createdAt, ...rest }: T) => ({
    ...rest,
    date: formatDateTime(createdAt),
  });
  return {
    ...user,
    joined: formatDateTime(user.createdAt),
    actions: actions.map(date),
    audits: audits.map(date),
  };
}

/** Yönetici kendi rolünü değiştiremez, son yönetici düşürülemez. */
export async function setRole(
  admin: Admin,
  userId: string,
  role: Role,
): Promise<ActionResult> {
  if (userId === admin.id) return FORBIDDEN;
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!user) return NOT_FOUND;
    if (user.role === role) return success;
    if (user.role === Role.ADMIN) {
      const admins = await tx.user.count({
        where: { role: Role.ADMIN, status: UserStatus.ACTIVE, deletedAt: null },
      });
      if (admins <= 1) return failure(409, "LAST_ADMIN");
    }
    await tx.user.update({ where: { id: userId }, data: { role } });
    await recordAudit(
      admin.id,
      "ROLE_CHANGED",
      "USER",
      userId,
      { from: user.role, to: role },
      tx,
    );
    return success;
  });
}

/**
 * Hesabı doğrudan açar veya kapatır (örneğin ele geçirilmiş hesap). Kurala
 * aykırılık için moderasyondaki "hesabı kapat" kararı kullanılır.
 */
export async function setStatus(
  admin: Admin,
  userId: string,
  status: UserStatus,
  note: string,
): Promise<ActionResult> {
  if (userId === admin.id) return FORBIDDEN;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { status: true, role: true },
  });
  if (!user) return NOT_FOUND;
  if (user.role === Role.ADMIN) return FORBIDDEN;
  if (user.status === status) return success;
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status } });
    if (status === UserStatus.SUSPENDED) {
      await tx.session.deleteMany({ where: { userId } });
    }
    await recordAudit(
      admin.id,
      "STATUS_CHANGED",
      "USER",
      userId,
      { from: user.status, to: status, note },
      tx,
    );
  });
  expireAuthor(userId);
  await refreshAuthorListings(userId);
  return success;
}

// ---------------------------------------------------------------- içerik

export function listGenresForAdmin() {
  return db.genre.findMany({
    orderBy: { order: "asc" },
    select: {
      slug: true,
      name: true,
      order: true,
      _count: { select: { works: true } },
    },
  });
}

export async function createGenre(
  admin: Admin,
  name: string,
): Promise<ActionResult> {
  const slug = slugify(name, 40);
  if (!slug) return failure(400, "INVALID_INPUT");
  const last = await db.genre.aggregate({ _max: { order: true } });
  const { count } = await db.genre.createMany({
    data: [{ slug, name, order: (last._max.order ?? 0) + 1 }],
    skipDuplicates: true,
  });
  if (!count) return failure(409, "ALREADY_EXISTS");
  await recordAudit(admin.id, "GENRE_CREATED", "GENRE", slug, { name });
  return success;
}

/** Adres (slug) değişmez, paylaşılan keşfet bağlantıları bozulmaz. */
export async function renameGenre(
  admin: Admin,
  slug: string,
  name: string,
): Promise<ActionResult> {
  const genre = await db.genre.findUnique({ where: { slug } });
  if (!genre) return NOT_FOUND;
  const taken = await db.genre.count({
    where: { name, slug: { not: slug } },
  });
  if (taken) return failure(409, "ALREADY_EXISTS");
  await db.genre.update({ where: { slug }, data: { name } });
  await recordAudit(admin.id, "GENRE_RENAMED", "GENRE", slug, {
    from: genre.name,
    to: name,
  });
  expireShelves();
  return success;
}

export async function moveGenre(
  admin: Admin,
  slug: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  return db.$transaction(async (tx) => {
    const genre = await tx.genre.findUnique({ where: { slug } });
    if (!genre) return NOT_FOUND;
    const isUp = direction === "up";
    const other = await tx.genre.findFirst({
      where: { order: isUp ? { lt: genre.order } : { gt: genre.order } },
      orderBy: { order: isUp ? "desc" : "asc" },
    });
    if (!other) return success;
    await tx.genre.update({ where: { slug }, data: { order: other.order } });
    await tx.genre.update({
      where: { slug: other.slug },
      data: { order: genre.order },
    });
    await recordAudit(
      admin.id,
      "GENRE_MOVED",
      "GENRE",
      slug,
      { direction },
      tx,
    );
    return success;
  });
}

export function searchTags(query: string) {
  const text = query.trim();
  return db.tag.findMany({
    where: text ? { name: { contains: text, mode: "insensitive" } } : {},
    orderBy: { name: "asc" },
    take: 50,
    select: {
      id: true,
      slug: true,
      name: true,
      _count: { select: { works: true } },
    },
  });
}

/** Görünen ad değişir; adres ve eşleşme (slug) aynı kalır. */
export async function renameTag(
  admin: Admin,
  id: string,
  name: string,
): Promise<ActionResult> {
  const tag = await db.tag.findUnique({
    where: { id },
    select: { name: true, slug: true, works: { select: { workId: true } } },
  });
  if (!tag) return NOT_FOUND;
  if (slugify(name) !== tag.slug) return failure(409, "TAG_SLUG_CHANGED");
  await db.tag.update({ where: { id }, data: { name } });
  await recordAudit(admin.id, "TAG_RENAMED", "TAG", id, {
    from: tag.name,
    to: name,
  });
  await refreshListings(tag.works.map(({ workId }) => workId));
  return success;
}

export async function searchWorksForAdmin(query: string) {
  const text = query.trim();
  if (!text) return [];
  return db.work.findMany({
    where: {
      deletedAt: null,
      OR: [
        { title: { contains: text, mode: "insensitive" } },
        { slug: { contains: text } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      hiddenAt: true,
      author: { select: { name: true, username: true } },
    },
  });
}

export function listPicks() {
  return db.editorPick.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      workId: true,
      work: { select: { title: true, slug: true } },
      editor: { select: { name: true } },
    },
  });
}

export async function removePick(
  admin: Admin,
  workId: string,
): Promise<ActionResult> {
  const result = await setEditorPick(admin.id, workId, false);
  await recordAudit(admin.id, "EDITOR_PICK_REMOVED", "WORK", workId);
  return result;
}

// ---------------------------------------------------------------- duyuru

/** Sitenin üstünde görünen tek duyuru: bitirilmemişlerin en yenisi. */
export async function getActiveAnnouncement() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag(ANNOUNCEMENT_TAG);
  return db.announcement.findFirst({
    where: { endedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, text: true, href: true },
  });
}

export async function listAnnouncements() {
  const rows = await db.announcement.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      text: true,
      href: true,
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

function expireAnnouncement(): void {
  revalidateTag(ANNOUNCEMENT_TAG, { expire: 0 });
}

export async function createAnnouncement(
  admin: Admin,
  { text, href }: AnnouncementInput,
): Promise<ActionResult> {
  const { id } = await db.announcement.create({
    data: { text, href: href || null, createdById: admin.id },
    select: { id: true },
  });
  await recordAudit(admin.id, "ANNOUNCEMENT_CREATED", "ANNOUNCEMENT", id, {
    text,
    href,
  });
  expireAnnouncement();
  return success;
}

export async function endAnnouncement(
  admin: Admin,
  id: string,
): Promise<ActionResult> {
  const { count } = await db.announcement.updateMany({
    where: { id, endedAt: null },
    data: { endedAt: new Date() },
  });
  if (!count) return NOT_FOUND;
  await recordAudit(admin.id, "ANNOUNCEMENT_ENDED", "ANNOUNCEMENT", id);
  expireAnnouncement();
  return success;
}
