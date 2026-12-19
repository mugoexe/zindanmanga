import { Role } from "@/generated/prisma/enums";

/** Susturulmuş kişi yorum ve inceleme yazamaz, okumaya devam eder. */
export function isMuted(user: { mutedUntil?: Date | null }): boolean {
  return Boolean(user.mutedUntil && user.mutedUntil > new Date());
}

const NEW_ACCOUNT_DAYS = 3;

/** İlk 3 gün: bağlantı paylaşamaz, yorum sınırı daha sıkıdır. */
export function isNewAccount(user: { createdAt?: Date }): boolean {
  if (!user.createdAt) return false;
  return Date.now() - user.createdAt.getTime() < NEW_ACCOUNT_DAYS * 86_400_000;
}

export const hasLink = (text: string) => /https?:\/\/|www\./i.test(text);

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
