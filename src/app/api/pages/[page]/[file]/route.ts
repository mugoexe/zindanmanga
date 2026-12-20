import { getObject } from "@/lib/storage";
import { pageFileKey } from "@/lib/page-segments";

const TYPES = { webp: "image/webp", avif: "image/avif" } as const;

/**
 * Görsel bölüm sayfaları. Yalnızca işlenmiş dosyalar verilir: taranmamış
 * özgün yüklemeler (yuklemeler/) bu adresten okunamaz. Adlar içerikten
 * türediği için yanıt süresiz önbelleklenir; Cloudflare kenarda saklar.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/pages/[page]/[file]">,
): Promise<Response> {
  const { page, file } = await params;
  const key = pageFileKey(page, file);
  const body = key ? await getObject(key) : null;
  if (!key || !body) return new Response(null, { status: 404 });
  const extension = file.endsWith(".avif") ? "avif" : "webp";
  return new Response(body, {
    headers: {
      "content-type": TYPES[extension],
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
