import {
  CHAPTER_MAX_PAGES,
  PAGE_MAX_BYTES,
  PAGE_TYPES,
  UPLOAD_BATCH_MAX,
} from "@/lib/page-limits";
import { z } from "@/lib/zod";

// Dosya adı alınmaz: depo anahtarını sunucu üretir.
export const requestPageUploadsSchema = z.object({
  chapterId: z.uuid(),
  files: z
    .array(
      z.object({
        type: z.enum(PAGE_TYPES),
        size: z.number().int().min(1).max(PAGE_MAX_BYTES),
      }),
    )
    .min(1)
    .max(UPLOAD_BATCH_MAX),
});

export const completePageUploadsSchema = z.object({
  chapterId: z.uuid(),
  pageIds: z.array(z.uuid()).min(1).max(UPLOAD_BATCH_MAX),
});

export const reorderPagesSchema = z.object({
  chapterId: z.uuid(),
  pageIds: z.array(z.uuid()).min(1).max(CHAPTER_MAX_PAGES),
});

export type ReorderPagesInput = z.output<typeof reorderPagesSchema>;
export type RequestPageUploadsInput = z.output<typeof requestPageUploadsSchema>;
export type CompletePageUploadsInput = z.output<
  typeof completePageUploadsSchema
>;
