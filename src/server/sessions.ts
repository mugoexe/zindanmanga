import { db } from "@/lib/db";

// Her sorguda userId vardır: başkasının oturum kimliği bilinse de işe yaramaz.

export function listSessions(userId: string) {
  return db.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { updatedAt: "desc" },
    // Oturum jetonu bilerek okunmaz, istemciye hiç gitmemeli.
    select: { id: true, userAgent: true, updatedAt: true },
    take: 50,
  });
}

export async function revokeSession(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const { count } = await db.session.deleteMany({
    where: { id: sessionId, userId },
  });
  return count > 0;
}

export async function revokeOtherSessions(
  userId: string,
  currentSessionId: string,
): Promise<void> {
  await db.session.deleteMany({
    where: { userId, id: { not: currentSessionId } },
  });
}

export async function hasPassword(userId: string): Promise<boolean> {
  const account = await db.account.findFirst({
    where: { userId, providerId: "credential", password: { not: null } },
    select: { id: true },
  });
  return account !== null;
}
