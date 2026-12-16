import { progressSchema } from "@/lib/validators/reading";
import { userRoute } from "@/server/api";
import { saveProgress } from "@/server/reading";

/** Okurken kaldığı yeri kaydeder. Sayfa kapanırken de gönderilebilir. */
export const PUT = userRoute(progressSchema, saveProgress);
