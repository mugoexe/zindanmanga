import { multiLine, stripHidden } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.comments.validation;

export const COMMENT_MAX = 2000;
const LINKS_MAX = 2;

// Yazı yönünü çeviren işaretler komşu metni de bozabilir.
const DIRECTION_MARKS = /[‪-‮⁦-⁩]/g;

export const commentSchema = z.object({
  body: multiLine(COMMENT_MAX, t.body)
    .transform((value) =>
      value.replace(DIRECTION_MARKS, "").replace(/\n{3,}/g, "\n\n"),
    )
    .refine((value) => stripHidden(value).trim() !== "", t.body)
    .refine(
      (value) => (value.match(/https?:\/\/|www\./gi) ?? []).length <= LINKS_MAX,
      t.links,
    ),
  // Formda işaretlenmemiş kutu hiç gelmez.
  isSpoiler: z.preprocess(
    (value) => value === "on" || value === true,
    z.boolean(),
  ),
});

export type CommentInput = z.output<typeof commentSchema>;

/** Neye yazıldığı: eser, bölüm veya yanıtlanan ana yorum. */
export const commentTargetSchema = z.object({
  kind: z.enum(["work", "chapter", "comment"]),
  id: z.uuid(),
});

export type CommentTarget = z.output<typeof commentTargetSchema>;

const SHORT = 20;

/** Tekrar karşılaştırması için sade hâl. "Teşekkürler" gibi kısa metin null. */
export function repeatKey(body: string): string | null {
  const key = stripHidden(body.replace(/\s+/g, " "))
    .toLocaleLowerCase("tr")
    // "I" Türkçede "ı" olur, "BAKIN" ile "bakin" ayrı sayılmasın.
    .replaceAll("ı", "i")
    .replace(/[^\p{L}\p{N}]/gu, "");
  return key.length < SHORT ? null : key;
}
