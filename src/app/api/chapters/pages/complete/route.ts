import { completePageUploadsSchema } from "@/lib/validators/chapter-page";
import { userRoute } from "@/server/api";
import { completePageUploads } from "@/server/chapter-pages";

/** Tarayıcı dosyaları depoya koyunca çağırır. */
export const POST = userRoute(completePageUploadsSchema, (user, body) =>
  completePageUploads(user.id, body),
);
