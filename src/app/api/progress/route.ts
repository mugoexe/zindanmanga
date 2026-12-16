import { mergeSchema, progressSchema } from "@/lib/validators/reading";
import { userRoute } from "@/server/api";
import { mergeProgress, saveProgress } from "@/server/reading";

/** Okurken kaldığı yeri kaydeder. Sayfa kapanırken de gönderilebilir. */
export const PUT = userRoute(progressSchema, saveProgress);

/** Misafirken tarayıcıda biriken yerleri hesaba taşır. */
export const POST = userRoute(mergeSchema, mergeProgress);
