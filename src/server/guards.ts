import { notFound, redirect } from "next/navigation";
import { Role } from "@/generated/prisma/enums";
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
