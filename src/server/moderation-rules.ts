import { Role } from "@/generated/prisma/enums";

/** Susturulmuş kişi yorum ve inceleme yazamaz, okumaya devam eder. */
export function isMuted(user: { mutedUntil?: Date | null }): boolean {
  return Boolean(user.mutedUntil && user.mutedUntil > new Date());
}

export const STAFF: readonly Role[] = [
  Role.MODERATOR,
  Role.EDITOR,
  Role.SHOP_MANAGER,
  Role.ADMIN,
];

/** Ekipten birine karar yalnızca yönetici verir, kimse kendine karar veremez. */
export function canModerate(
  moderator: { id: string; role: Role },
  owner: { id: string; role: Role },
): boolean {
  if (moderator.id === owner.id) return false;
  return moderator.role === Role.ADMIN || !STAFF.includes(owner.role);
}
