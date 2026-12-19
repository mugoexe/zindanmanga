import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** Yönetim kaydına yazar. Kayıt sonradan değiştirilemez (tetikleyici). */
export async function recordAudit(
  actorId: string,
  action: string,
  targetType?: string,
  targetId?: string,
  details?: Prisma.InputJsonValue,
  client: Pick<typeof db, "auditLog"> = db,
): Promise<void> {
  await client.auditLog.create({
    data: { actorId, action, targetType, targetId, details },
  });
}
