import { getObject } from "@/lib/storage";
import { avatarKey } from "@/server/avatar";

const FILE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/;

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/avatars/[file]">,
): Promise<Response> {
  const { file } = await params;
  // Depodaki başka dosyalara bu adresten ulaşılamaz.
  const body = FILE.test(file) ? await getObject(avatarKey(file)) : null;
  if (!body) return new Response(null, { status: 404 });

  return new Response(body, {
    headers: {
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      // Her görselin adı tek seferlik, içerik hiç değişmez.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
