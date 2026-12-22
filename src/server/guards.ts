import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Role } from "@/generated/prisma/enums";
import { env } from "@/lib/env";
import { signInPath } from "@/lib/next-path";
import { getCurrentUser, type CurrentUser } from "@/lib/session";

// Sayfalarda ve sunucu işlemlerinde ilk satırda çağrılır. Yalnızca layout'ta
// çağırmak yetmez: layout, sayfa geçişlerinde yeniden çalışmaz.

/** Giriş yapmamış kişiyi girişe gönderir, sonra `returnTo` adresine döndürür. */
export async function requireUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(signInPath(returnTo));
  return user;
}

export function hasRole(role: Role, allowed: readonly Role[]): boolean {
  return role === Role.ADMIN || allowed.includes(role);
}

/** Rolü yetmeyen "bulunamadı" sayfasını görür. Admin hep geçer. */
export async function requireRole(
  returnTo: string,
  ...allowed: Role[]
): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  if (!hasRole(user.role, allowed)) notFound();
  return user;
}

/** Kayıt başkasınınsa "bulunamadı". Admin de geçemez, onun işlemleri ayrı yazılır. */
export async function requireOwner(
  returnTo: string,
  ownerId: string,
): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  if (user.id !== ownerId) notFound();
  return user;
}

const allowedIps = (env.STAFF_ALLOWED_IPS ?? "")
  .split(",")
  .map((ip) => ip.trim())
  .filter(Boolean);

/** Ters vekil x-forwarded-for başlığını gerçek istemci IP'siyle ezmelidir. */
async function isAllowedIp(): Promise<boolean> {
  if (allowedIps.length === 0) return true;
  const forwarded = (await headers()).get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() ?? "";
  return allowedIps.includes(ip);
}

/**
 * Yönetim ve moderasyon ekranları: rol, izinli IP ve iki aşamalı giriş ister.
 * İki aşamalı girişi kapalı olan, kurması için güvenlik sayfasına gider.
 */
export async function requireStaff(
  returnTo: string,
  ...allowed: Role[]
): Promise<CurrentUser> {
  const user = await requireRole(returnTo, ...allowed);
  if (!(await isAllowedIp())) notFound();
  if (!user.twoFactorEnabled) redirect("/hesap/guvenlik?iki-asama=gerekli");
  return user;
}

/** Yönlendirmesiz yönetici denetimi (dosya indirme uçları için). */
export async function isStaff(
  user: Pick<CurrentUser, "role" | "twoFactorEnabled">,
  ...allowed: Role[]
): Promise<boolean> {
  return (
    hasRole(user.role, allowed) &&
    user.twoFactorEnabled === true &&
    (await isAllowedIp())
  );
}
