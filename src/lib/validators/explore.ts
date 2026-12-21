import { AgeRating, WorkStage, WorkType } from "@/generated/prisma/enums";
import { z } from "@/lib/zod";

export const CHAPTER_STEPS = [5, 10, 25, 50, 100] as const;
export const SORTS = ["populer", "yeni", "puan"] as const;
export type Sort = (typeof SORTS)[number];

const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(100);

/** Adresteki filtreler. Bozuk olan yok sayılır, sayfa yine açılır. */
export const exploreSchema = z.object({
  q: z.string().trim().min(1).max(100).optional().catch(undefined),
  bicim: z.enum(WorkType).optional().catch(undefined),
  tur: slug.optional().catch(undefined),
  etiket: slug.optional().catch(undefined),
  durum: z.enum(WorkStage).optional().catch(undefined),
  yas: z.enum(AgeRating).optional().catch(undefined),
  bolum: z.coerce
    .number()
    .refine((value) => CHAPTER_STEPS.some((step) => step === value))
    .optional()
    .catch(undefined),
  sirala: z.enum(SORTS).catch("populer"),
  imlec: z.uuid().optional().catch(undefined),
});

export type ExploreQuery = z.output<typeof exploreSchema>;

/** Verilen filtrelerin adresi. Sayfa her değişiklikte başa döner. */
export function explorePath(query: Partial<ExploreQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || (key === "sirala" && value === "populer")) {
      continue;
    }
    params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `/kesfet?${search}` : "/kesfet";
}
