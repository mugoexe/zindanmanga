import { createHmac } from "node:crypto";
import { env } from "@/lib/env";
import { mapSegments, type PageSegments } from "@/lib/page-segments";
import {
  pageUrlExpiry,
  signPagePath,
  verifyPagePath,
} from "@/lib/page-url-signing";

// AUTH_SECRET'tan yalnızca bu işe yarayan bir anahtar türetilir.
const key = createHmac("sha256", env.AUTH_SECRET)
  .update("zindan:page-url")
  .digest();

const PREFIX = "sayfalar/";

/**
 * Okura gidecek sayfaları kısa ömürlü imzalı adreslere çevirir. Yalnızca
 * görünürlüğü denetlenmiş bölüm için, istek anında çağrılır (önbelleğe girmez).
 */
export function signPages<Page extends { segments: PageSegments }>(
  pages: Page[],
  now = Date.now(),
): Page[] {
  const expires = pageUrlExpiry(now);
  return pages.map((page) => ({
    ...page,
    segments: mapSegments(page.segments, (storageKey) =>
      signPagePath(key, storageKey.slice(PREFIX.length), expires),
    ),
  }));
}

export function checkPagePath(
  path: string,
  expires: string | null,
  signature: string | null,
  now: number,
) {
  return verifyPagePath(key, path, expires, signature, now);
}
