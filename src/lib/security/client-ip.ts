import { headers } from "next/headers";

/**
 * İsteği yapanın IP'si. Canlıda ters vekil x-forwarded-for başlığını gerçek
 * istemci IP'siyle ezmelidir, yoksa istemci kendi değerini yazabilir.
 */
export async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0]?.trim() ?? "";
}
