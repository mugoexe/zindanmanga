import { z } from "@/lib/zod";
import { multiLine, singleLine } from "@/lib/validators/text";
import tr from "@/messages/tr.json";

const t = tr.lists.validation;

export const LIST_LIMIT = 50;
export const LIST_ITEM_LIMIT = 200;

export const readingListSchema = z.object({
  title: singleLine(80, t.title),
  description: multiLine(500, t.description),
  isPublic: z.preprocess(
    (value) => value === "on" || value === true,
    z.boolean(),
  ),
});

export type ReadingListInput = z.output<typeof readingListSchema>;
