import { headers } from "next/headers";
import { cache } from "react";
import { UserStatus } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * İstekteki kullanıcı. Durumu her istekte veritabanından okunur: askıya alınan
 * veya silinen hesap, oturumu duruyor olsa bile hemen dışarıda kalır.
 */
export const getCurrentUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const user = await db.user.findFirst({
    where: {
      id: session.user.id,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    },
    select: {
      id: true,
      email: true,
      name: true,
      username: true,
      image: true,
      role: true,
      adultConfirmedAt: true,
      adultRejectedAt: true,
      mutedUntil: true,
      premiumUntil: true,
      twoFactorEnabled: true,
      createdAt: true,
    },
  });
  return user && { ...user, sessionId: session.session.id };
});

export type CurrentUser = NonNullable<
  Awaited<ReturnType<typeof getCurrentUser>>
>;
