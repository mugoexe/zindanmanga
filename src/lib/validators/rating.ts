import { checkbox, isBlank, publicText } from "@/lib/validators/comment";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.rating.validation;

export const REVIEW_MAX = 4000;

export const ratingSchema = z.object({
  score: z.coerce.number(t.score).int(t.score).min(1, t.score).max(5, t.score),
  // Boş inceleme "" olarak kalır, sunucu null yazar.
  review: publicText(REVIEW_MAX, t.review).transform((value) =>
    isBlank(value) ? "" : value,
  ),
  isSpoiler: checkbox,
});

export type RatingInput = z.output<typeof ratingSchema>;
