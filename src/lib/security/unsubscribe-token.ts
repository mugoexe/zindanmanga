import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";

const sign = (userId: string) =>
  createHmac("sha256", env.AUTH_SECRET)
    .update(`zindan:unsubscribe:${userId}`)
    .digest();

/**
 * E-postadaki kapatma bağlantısının anahtarı. Giriş istemez, yalnızca özeti
 * kapatmaya yarar. Süresi dolmaz: eski e-postadan da kapatılabilmeli.
 */
export function unsubscribeToken(userId: string): string {
  return `${userId}.${sign(userId).toString("base64url")}`;
}

/** Geçerliyse kullanıcının kimliği. */
export function readUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const [userId = "", signature = ""] = token.split(".");
  if (!z.uuid().safeParse(userId).success) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(userId);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? userId
    : null;
}
