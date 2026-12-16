import { multiLine, stripHidden } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.comments.validation;

export const COMMENT_MAX = 2000;
const LINKS_MAX = 2;

// Yazı yönünü çeviren işaretler komşu metni de bozabilir.
const DIRECTION_MARKS = /[‪-‮⁦-⁩]/g;

/** Okurların herkese açık yazdığı düz metin: yorum ve inceleme. */
export const publicText = (max: number, error: string) =>
  multiLine(max, error)
    .transform((value) =>
      value.replace(DIRECTION_MARKS, "").replace(/\n{3,}/g, "\n\n"),
    )
    .refine(
      (value) => (value.match(/https?:\/\/|www\./gi) ?? []).length <= LINKS_MAX,
      t.links,
    );

export const isBlank = (value: string) => stripHidden(value).trim() === "";

// Formda işaretlenmemiş kutu hiç gelmez.
export const checkbox = z.preprocess(
  (value) => value === "on" || value === true,
  z.boolean(),
);

export const commentSchema = z.object({
  body: publicText(COMMENT_MAX, t.body).refine(
    (value) => !isBlank(value),
    t.body,
  ),
  isSpoiler: checkbox,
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
