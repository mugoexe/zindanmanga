import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getCurrentUser } from "@/lib/session";
import { exportUserData } from "@/server/data-export";

const LIMIT = { window: 24 * 60 * 60, max: 5 };

/** Kişinin kendi verisi, indirilecek bir JSON dosyası olarak. */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if (!(await consumeRateLimit(`export:${user.id}`, LIMIT)).allowed) {
    return Response.json({ error: "TOO_MANY_REQUESTS" }, { status: 429 });
  }
  const data = await exportUserData(user.id);
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="zindan-verilerim-${day}.json"`,
      "cache-control": "no-store",
    },
  });
}
