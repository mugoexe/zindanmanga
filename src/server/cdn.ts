import { env } from "@/lib/env";
import { log } from "@/lib/log";

const API = "https://api.cloudflare.com/client/v4/zones";
// Cloudflare tek istekte en fazla 100 etiket kabul eder.
const BATCH = 100;

/** Sayfa yanıtının CDN etiketleri; kaldırmada bu etiketle temizlenir. */
export function pageCacheTags(workId: string): string[] {
  return [`eser-${workId}`];
}

/**
 * Kaldırılan eserin görsellerini CDN'den siler. Anahtar tanımlı değilse
 * (geliştirme) bir şey yapmaz: kopyalar en geç imza süresi dolunca düşer,
 * kaynak sunucu da gizlenmiş içeriği vermez. Hata kullanıcıya yansımaz.
 */
export async function purgeWorkPages(workIds: string[]): Promise<void> {
  const zone = env.CLOUDFLARE_ZONE_ID;
  const token = env.CLOUDFLARE_PURGE_TOKEN;
  if (!zone || !token || workIds.length === 0) return;
  const tags = [...new Set(workIds.flatMap(pageCacheTags))];
  for (let index = 0; index < tags.length; index += BATCH) {
    try {
      const response = await fetch(`${API}/${zone}/purge_cache`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ tags: tags.slice(index, index + BATCH) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        log.error("cdn.purge_failed", { status: response.status });
      }
    } catch (error) {
      log.error("cdn.purge_failed", { error });
    }
  }
}
