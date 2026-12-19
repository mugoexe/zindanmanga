import { FilterAction, Role, UserStatus } from "@/generated/prisma/enums";
import { singleLine } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.admin.validation;

export const roleSchema = z.object({ role: z.enum(Role, t.role) });

export const statusSchema = z.object({
  status: z.enum(UserStatus, t.status),
  note: singleLine(300, t.note),
});

export const genreSchema = z.object({ name: singleLine(40, t.genre) });

export const termSchema = z.object({
  term: singleLine(100, t.term).refine(
    (value) => (value.match(/\p{L}/gu) ?? []).length >= 2,
    t.term,
  ),
  action: z.enum(FilterAction, t.filterAction),
});

export const settingsSchema = z.object({
  firstChapterReview: z.preprocess(
    (value) => value === "on" || value === true,
    z.boolean(),
  ),
});

export const tagSchema = z.object({ name: singleLine(30, t.tag) });

/** Site içi yol ("/kesfet") veya https adresi. "//kotu.example" olmaz. */
const href = z
  .string()
  .trim()
  .max(300, t.href)
  .refine(
    (value) =>
      value === "" ||
      /^\/(?!\/)[^\s\\]*$/.test(value) ||
      (/^https:\/\/[^\s]+$/.test(value) && URL.canParse(value)),
    t.href,
  );

export const announcementSchema = z.object({
  text: singleLine(300, t.announcement),
  href,
});

export type AnnouncementInput = z.output<typeof announcementSchema>;
