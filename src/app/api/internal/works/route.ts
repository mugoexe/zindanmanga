import { z } from "zod";
import { isInternalRequest } from "@/lib/security/internal-token";
import { expireWorks } from "@/server/work-cache";

const schema = z.object({ workIds: z.array(z.uuid()).max(500) });

/** Worker, yayımladığı eserlerin sayfalarını buradan tazeletir. */
export async function POST(request: Request): Promise<Response> {
  if (!isInternalRequest(request)) return new Response(null, { status: 404 });
  const json: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 400 });
  await expireWorks({ id: { in: parsed.data.workIds } });
  return new Response(null, { status: 204 });
}
