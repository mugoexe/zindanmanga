import { z } from "zod";
import { userRoute } from "@/server/api";
import { listOwnPages } from "@/server/chapter-pages";
import { failure } from "@/server/result";

const schema = z.object({ chapterId: z.uuid() });

/** Stüdyo, işlenen sayfaların durumunu buradan yoklar. */
export const POST = userRoute(schema, async (user, { chapterId }) => {
  const pages = await listOwnPages(user.id, chapterId);
  return pages ? { error: null, pages } : failure(404, "NOT_FOUND");
});
