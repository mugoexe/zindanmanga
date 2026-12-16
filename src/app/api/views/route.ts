import { viewSchema } from "@/lib/validators/reading";
import { publicRoute } from "@/server/api";
import { countView } from "@/server/views";

/** Bölüm açılınca bir kez çağrılır. Sayılıp sayılmadığı söylenmez. */
export const POST = publicRoute(viewSchema, (user, { chapterId }, request) =>
  countView(user, chapterId, request.headers),
);
