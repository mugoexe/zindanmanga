import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Worker ile site aynı AUTH_SECRET'ı bilir. Sırrın kendisi ağdan geçmez,
// ondan türetilen ve yalnızca bu işe yarayan bir anahtar gider.
export const internalToken = createHmac("sha256", env.AUTH_SECRET)
  .update("zindan:internal-api")
  .digest("hex");

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export function isInternalRequest(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(sha256(header), sha256(`Bearer ${internalToken}`));
}
