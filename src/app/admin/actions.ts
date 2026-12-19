"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  announcementSchema,
  genreSchema,
  roleSchema,
  settingsSchema,
  statusSchema,
  tagSchema,
  termSchema,
} from "@/lib/validators/admin";
import { addTerm, removeTerm } from "@/server/content-filter";
import { saveSettings } from "@/server/settings";
import {
  createAnnouncement,
  createGenre,
  endAnnouncement,
  moveGenre,
  removePick,
  renameGenre,
  renameTag,
  setRole,
  setStatus,
} from "@/server/admin";
import { requireStaff } from "@/server/guards";
import { failure, type ActionResult } from "@/server/result";

// Hepsi yalnızca yöneticiye açık (requireStaff, ek rol verilmeden).

const INVALID = failure(400, "INVALID_INPUT");
const uuid = z.uuid();
const genreSlug = z.string().regex(/^[a-z0-9-]{1,40}$/);

async function done(result: ActionResult, path: string): Promise<ActionResult> {
  if (!result.error) revalidatePath(path);
  return result;
}

export async function setRoleAction(
  userId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/kullanicilar");
  const id = uuid.safeParse(userId);
  const values = roleSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(
    await setRole(admin, id.data, values.data.role),
    `/admin/kullanicilar/${id.data}`,
  );
}

export async function setStatusAction(
  userId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/kullanicilar");
  const id = uuid.safeParse(userId);
  const values = statusSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(
    await setStatus(admin, id.data, values.data.status, values.data.note),
    `/admin/kullanicilar/${id.data}`,
  );
}

export async function createGenreAction(input: unknown): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const values = genreSchema.safeParse(input);
  if (!values.success) return INVALID;
  return done(await createGenre(admin, values.data.name), "/admin/icerik");
}

export async function renameGenreAction(
  slug: unknown,
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const key = genreSlug.safeParse(slug);
  const values = genreSchema.safeParse(input);
  if (!key.success || !values.success) return INVALID;
  return done(
    await renameGenre(admin, key.data, values.data.name),
    "/admin/icerik",
  );
}

export async function moveGenreAction(
  slug: unknown,
  direction: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const key = genreSlug.safeParse(slug);
  const way = z.enum(["up", "down"]).safeParse(direction);
  if (!key.success || !way.success) return INVALID;
  return done(await moveGenre(admin, key.data, way.data), "/admin/icerik");
}

export async function renameTagAction(
  tagId: unknown,
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const id = uuid.safeParse(tagId);
  const values = tagSchema.safeParse(input);
  if (!id.success || !values.success) return INVALID;
  return done(
    await renameTag(admin, id.data, values.data.name),
    "/admin/icerik",
  );
}

export async function removePickAction(workId: unknown): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const id = uuid.safeParse(workId);
  if (!id.success) return INVALID;
  return done(await removePick(admin, id.data), "/admin/icerik");
}

export async function createAnnouncementAction(
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/duyurular");
  const values = announcementSchema.safeParse(input);
  if (!values.success) return INVALID;
  return done(await createAnnouncement(admin, values.data), "/admin/duyurular");
}

export async function endAnnouncementAction(
  announcementId: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/duyurular");
  const id = uuid.safeParse(announcementId);
  if (!id.success) return INVALID;
  return done(await endAnnouncement(admin, id.data), "/admin/duyurular");
}

export async function addTermAction(input: unknown): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const values = termSchema.safeParse(input);
  if (!values.success) return INVALID;
  return done(
    await addTerm(admin.id, values.data.term, values.data.action),
    "/admin/icerik",
  );
}

export async function removeTermAction(termId: unknown): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const id = uuid.safeParse(termId);
  if (!id.success) return INVALID;
  return done(await removeTerm(admin.id, id.data), "/admin/icerik");
}

export async function saveSettingsAction(
  input: unknown,
): Promise<ActionResult> {
  const admin = await requireStaff("/admin/icerik");
  const values = settingsSchema.safeParse(input);
  if (!values.success) return INVALID;
  await saveSettings(admin.id, values.data);
  return done({ error: null }, "/admin/icerik");
}
