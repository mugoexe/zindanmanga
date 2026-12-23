import { FilterAction, Role, UserStatus } from "@/generated/prisma/enums";
import { FEE_PERCENT_MAX } from "@/lib/tips";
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
  // Formdan metin gelir; boş ya da tam sayı olmayan değer reddedilir.
  platformFeePercent: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() !== "" ? Number(value) : value,
    z
      .number(tr.admin.settings.feeInvalid)
      .int(tr.admin.settings.feeInvalid)
      .min(0, tr.admin.settings.feeInvalid)
      .max(FEE_PERCENT_MAX, tr.admin.settings.feeInvalid),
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

/** Tanıtım kartı: bağlantı zorunlu (site içi yol ya da https). */
export const promoSchema = z.object({
  title: singleLine(80, t.promoTitle),
  body: singleLine(200, t.promoBody),
  href: href.refine((value) => value !== "", t.href),
  placement: z.enum(["WORK_PAGE", "CHAPTER_END"]),
});

export type PromoInput = z.output<typeof promoSchema>;
