import { connection } from "next/server";
import { checkHealth } from "@/server/health";

/**
 * Dış izleme ve yük dengeleyici için. Kimlik istemez, yalnızca bağımlılıkların
 * açık olup olmadığını söyler.
 */
export async function GET(): Promise<Response> {
  await connection();
  const health = await checkHealth();
  return Response.json(health, {
    status: health.ok ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}
