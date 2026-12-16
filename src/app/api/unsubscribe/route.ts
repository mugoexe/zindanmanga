import { readUnsubscribeToken } from "@/lib/security/unsubscribe-token";
import { turnOffDigest } from "@/server/digest";

/**
 * E-posta uygulamasının "abonelikten çık" düğmesi buraya POST gönderir. Oturum
 * ve kaynak site yoktur, yetki imzalı anahtardır. GET yoktur: bağlantıları
 * tarayan güvenlik yazılımları özeti kendiliğinden kapatmasın.
 */
export async function POST(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("anahtar");
  const userId = readUnsubscribeToken(token);
  if (!userId) return new Response(null, { status: 400 });
  await turnOffDigest(userId);
  return new Response(null, { status: 200 });
}
