import type { Prisma } from "@/generated/prisma/client";
import { EarningSource } from "@/generated/prisma/enums";
import type { EarningRange } from "@/lib/earning-period";
import { db } from "@/lib/db";
import { splitEarning } from "@/lib/tips";

// Yazar kazancı. Her okur harcamasının (bölüm açma, bahşiş) karşılığı,
// harcamayla aynı işlemde yazılır: biri olmadan öteki olmaz. Kayıt o anki
// platform payını saklar ve değiştirilemez (tetikleyici).

export const EARNINGS_PAGE_SIZE = 20;

export async function recordEarning(
  tx: Prisma.TransactionClient,
  input: {
    authorId: string;
    source: EarningSource;
    gross: number;
    feePercent: number;
    walletTxId: string;
    unlockId?: string;
    tipId?: string;
  },
): Promise<void> {
  const { fee, net } = splitEarning(input.gross, input.feePercent);
  await tx.authorEarning.create({ data: { ...input, fee, net } });
}

const inRange = ({ from, to }: EarningRange) =>
  from || to ? { createdAt: { gte: from, lt: to } } : {};

/** Yazarın toplamları (brüt, platform payı, net) ve kaynağa göre net. */
export async function getEarningTotals(
  authorId: string,
  range: EarningRange = {},
) {
  const groups = await db.authorEarning.groupBy({
    by: ["source"],
    where: { authorId, ...inRange(range) },
    _sum: { gross: true, fee: true, net: true },
    _count: true,
  });
  const totals = { gross: 0, fee: 0, net: 0, count: 0, unlock: 0, tip: 0 };
  for (const group of groups) {
    totals.gross += group._sum.gross ?? 0;
    totals.fee += group._sum.fee ?? 0;
    totals.net += group._sum.net ?? 0;
    totals.count += group._count;
    if (group.source === EarningSource.UNLOCK)
      totals.unlock += group._sum.net ?? 0;
    else totals.tip += group._sum.net ?? 0;
  }
  return totals;
}

/** Yazarın kazanç hareketleri, yeniden eskiye (uuid7 kimlik zaman sıralı). */
export async function listEarnings(
  authorId: string,
  cursor?: string,
  range: EarningRange = {},
) {
  const rows = await db.authorEarning.findMany({
    where: { authorId, ...inRange(range) },
    orderBy: { id: "desc" },
    take: EARNINGS_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor, authorId }, skip: 1 }),
    select: {
      id: true,
      source: true,
      gross: true,
      feePercent: true,
      fee: true,
      net: true,
      createdAt: true,
      unlock: {
        select: {
          chapter: {
            select: { number: true, work: { select: { title: true } } },
          },
        },
      },
      tip: {
        select: {
          message: true,
          work: { select: { title: true } },
          sender: {
            select: { id: true, name: true, username: true, purgedAt: true },
          },
        },
      },
    },
  });
  return {
    items: rows.slice(0, EARNINGS_PAGE_SIZE),
    next:
      rows.length > EARNINGS_PAGE_SIZE
        ? rows[EARNINGS_PAGE_SIZE - 1]!.id
        : null,
  };
}
