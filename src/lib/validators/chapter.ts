import { CHAPTER_PRICE_MAX, LOCK_MAX_DAYS } from "@/lib/chapter-lock";
import { cleanDocument } from "@/lib/chapter-document";
import { multiLine, stripHidden } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.chapter.validation;

export const CHAPTER_TITLE_MAX = 150;
export const AUTHOR_NOTE_MAX = 1000;

// Otomatik kayıt: yazara soru sormadan temizlenir, yalnızca sığmayan reddedilir.
export const saveChapterSchema = z.object({
  id: z.uuid(),
  revision: z.int().min(1),
  /** Çakışmada yazar "bu hâli kaydet" dediyse. */
  overwrite: z.boolean().default(false),
  title: z
    .string()
    .transform((value) => stripHidden(value).trim())
    .pipe(z.string().max(CHAPTER_TITLE_MAX)),
  authorNote: multiLine(AUTHOR_NOTE_MAX, t.note),
  content: z.unknown().transform((value, context) => {
    const document = cleanDocument(value);
    if (document) return document;
    context.addIssue({ code: "custom", message: "INVALID_DOCUMENT" });
    return z.NEVER;
  }),
});

export type SaveChapterInput = z.output<typeof saveChapterSchema>;

export const chapterDetailsSchema = saveChapterSchema.pick({
  id: true,
  title: true,
  authorNote: true,
});

export type ChapterDetailsInput = z.output<typeof chapterDetailsSchema>;

const YEAR = 366 * 24 * 60 * 60 * 1000;

export const chapterStatusSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("DRAFT") }),
  z.object({ status: z.literal("PUBLISHED") }),
  z.object({
    status: z.literal("SCHEDULED"),
    publishAt: z.iso
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .refine((date) => {
        const wait = date.getTime() - Date.now();
        return wait > 0 && wait < YEAR;
      }, t.publishAt),
  }),
]);

export type ChapterStatusInput = z.output<typeof chapterStatusSchema>;

const LOCK_MAX = LOCK_MAX_DAYS * 24 * 60 * 60 * 1000;

/**
 * İkisi de null kilidi kaldırır. Yalnızca tarih: zamanlı kilit, beklenir.
 * Tarih ve fiyat: erken erişim, jetonla öne alınır. Yalnızca fiyat: bölüm
 * kalıcı olarak ücretlidir.
 */
export const chapterLockSchema = z.object({
  unlockAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((date) => {
      const wait = date.getTime() - Date.now();
      return wait > 0 && wait <= LOCK_MAX;
    }, t.unlockAt)
    .nullable(),
  unlockPrice: z
    .number()
    .int(t.unlockPrice)
    .min(1, t.unlockPrice)
    .max(CHAPTER_PRICE_MAX, t.unlockPrice)
    .nullable()
    .default(null),
});

export type ChapterLockInput = z.output<typeof chapterLockSchema>;
