import { z } from "@/lib/zod";
import {
  AgeRating,
  ContentWarning,
  WorkStage,
  WorkType,
} from "@/generated/prisma/enums";
import { slugify } from "@/lib/slug";
import { multiLine, singleLine } from "@/lib/validators/text";
import tr from "@/messages/tr.json";

const t = tr.studio.validation;

export const SYNOPSIS_MAX = 2000;
export const TAGS_MAX = 10;

/** "#Deniz, kış ,deniz" → ["deniz", "kış"]. Aynı adrese düşenler tek sayılır. */
function parseTags(value: string): string[] {
  const bySlug = new Map<string, string>();
  for (const part of value.split(",")) {
    const name = part
      .replaceAll("#", "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase("tr");
    if (name && !bySlug.has(slugify(name))) bySlug.set(slugify(name), name);
  }
  return [...bySlug.values()];
}

const tag = singleLine(30, t.tag).refine((name) => slugify(name) !== "", t.tag);

const fields = z.object({
  title: singleLine(120, t.title),
  genre: z.string(t.genre).regex(/^[a-z-]{1,40}$/, t.genre),
  synopsis: multiLine(SYNOPSIS_MAX, t.synopsis),
  tags: z
    .string()
    .max(1000, t.tagCount)
    .transform(parseTags)
    .pipe(z.array(tag).max(TAGS_MAX, t.tagCount)),
  ageRating: z.enum(AgeRating, t.ageRating),
  // Yeni eser formunda sorulmaz.
  stage: z.enum(WorkStage).default(WorkStage.ONGOING),
  // Formda hiç işaretlenmemiş alan gelmez, tek işaretli olan dizi olmaz.
  warnings: z.preprocess(
    (value) => (value === undefined ? [] : [value].flat()),
    z.array(z.enum(ContentWarning)).max(Object.keys(ContentWarning).length),
  ),
});

const isAgeRatingConsistent = ({
  ageRating,
  warnings,
}: z.output<typeof fields>) =>
  ageRating === AgeRating.AGE_18 ||
  !warnings.includes(ContentWarning.SEXUAL_CONTENT);

export const workSchema = fields.refine(isAgeRatingConsistent, {
  path: ["ageRating"],
  error: t.adultOnly,
});

// Biçim yalnızca açılışta seçilir: bölümlerin yapısı ona bağlı. Formda ilk
// alan olduğu için hata sırasında da başta durur.
export const newWorkSchema = z
  .object({ type: z.enum(WorkType, t.type) })
  .extend(fields.shape)
  .extend({ original: z.literal("on", t.original) })
  .refine(isAgeRatingConsistent, { path: ["ageRating"], error: t.adultOnly });

export type WorkInput = z.output<typeof workSchema>;
