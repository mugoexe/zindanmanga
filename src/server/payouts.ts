import { Prisma } from "@/generated/prisma/client";
import { PayoutStatus, WalletTxKind } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { PAYOUT_MIN } from "@/lib/tips";
import type { payoutReviewSchema } from "@/lib/validators/payouts";
import type { z } from "zod";
import { failure, success, type ActionResult } from "@/server/result";

export const PAYOUTS_PAGE_SIZE = 20;
const OPEN: PayoutStatus[] = [PayoutStatus.PENDING, PayoutStatus.APPROVED];
const COUNTED: PayoutStatus[] = [...OPEN, PayoutStatus.PAID];

/**
 * Yazarın ödenebilir bakiyesi: net kazanç − ödenen − açık talepler.
 * Reddedilen talep bakiyeyi geri bırakır.
 */
export async function getPayoutBalance(authorId: string) {
  const [earned, payouts] = await Promise.all([
    db.authorEarning.aggregate({ where: { authorId }, _sum: { net: true } }),
    db.payout.groupBy({
      by: ["status"],
      where: { authorId, status: { in: COUNTED } },
      _sum: { amount: true },
    }),
  ]);
  const sumOf = (statuses: PayoutStatus[]) =>
    payouts
      .filter((group) => statuses.includes(group.status))
      .reduce((total, group) => total + (group._sum.amount ?? 0), 0);
  const net = earned._sum.net ?? 0;
  const paid = sumOf([PayoutStatus.PAID]);
  const open = sumOf(OPEN);
  return { net, paid, open, available: net - paid - open };
}

/**
 * Yazar elle ödeme talebi açar. Aynı anda tek açık talep olur (kısmi
 * benzersiz dizin): eşzamanlı iki talepten biri reddedilir.
 */
export async function requestPayout(
  author: { id: string },
  { amount }: { amount: number },
): Promise<ActionResult> {
  if (amount < PAYOUT_MIN) return failure(400, "PAYOUT_TOO_SMALL");
  const { available } = await getPayoutBalance(author.id);
  if (amount > available) return failure(409, "PAYOUT_TOO_MUCH");
  try {
    await db.payout.create({ data: { authorId: author.id, amount } });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return failure(409, "PAYOUT_OPEN");
    }
    throw error;
  }
  log.info("payout.requested", { authorId: author.id, amount });
  return success;
}

export async function listOwnPayouts(authorId: string) {
  return db.payout.findMany({
    where: { authorId },
    orderBy: { id: "desc" },
    take: PAYOUTS_PAGE_SIZE,
    select: {
      id: true,
      amount: true,
      status: true,
      reference: true,
      rejectReason: true,
      reviewedAt: true,
      paidAt: true,
      createdAt: true,
    },
  });
}

const FROM: Record<"APPROVE" | "PAY" | "REJECT", PayoutStatus[]> = {
  APPROVE: [PayoutStatus.PENDING],
  PAY: OPEN,
  REJECT: OPEN,
};
const TO = {
  APPROVE: PayoutStatus.APPROVED,
  PAY: PayoutStatus.PAID,
  REJECT: PayoutStatus.REJECTED,
} as const;

/**
 * Yönetici kararı. Geçiş koşullu güncellemeyle yapılır: iki yönetici aynı
 * talebi aynı anda işlerse yalnızca biri geçer. Karar denetim kaydına düşer.
 */
export async function reviewPayout(
  adminId: string,
  input: z.output<typeof payoutReviewSchema>,
  now = new Date(),
): Promise<ActionResult> {
  return db.$transaction(async (tx) => {
    const payout = await tx.payout.findUnique({
      where: { id: input.id },
      select: { status: true, authorId: true, amount: true },
    });
    if (!payout) return failure(404, "NOT_FOUND");
    // Yönetici kendi talebini onaylayamaz (görev ayrılığı).
    if (payout.authorId === adminId) return failure(403, "FORBIDDEN");
    const { count } = await tx.payout.updateMany({
      where: { id: input.id, status: { in: FROM[input.action] } },
      data: {
        status: TO[input.action],
        reviewedById: adminId,
        reviewedAt: now,
        ...(input.action === "PAY" && {
          paidAt: now,
          reference: input.reference,
        }),
        ...(input.action === "REJECT" && { rejectReason: input.reason }),
      },
    });
    if (count !== 1) return failure(409, "PAYOUT_STATE");
    await recordAudit(
      adminId,
      `PAYOUT_${TO[input.action]}`,
      "PAYOUT",
      input.id,
      { from: payout.status, amount: payout.amount },
      tx,
    );
    return success;
  });
}

export async function listAdminPayouts(
  status: PayoutStatus | null,
  cursor?: string,
) {
  const rows = await db.payout.findMany({
    where: status ? { status } : {},
    orderBy: { id: "desc" },
    take: PAYOUTS_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      amount: true,
      status: true,
      reference: true,
      rejectReason: true,
      createdAt: true,
      reviewedAt: true,
      author: { select: { id: true, name: true, username: true, email: true } },
      reviewedBy: { select: { name: true } },
    },
  });
  return {
    items: rows.slice(0, PAYOUTS_PAGE_SIZE),
    next:
      rows.length > PAYOUTS_PAGE_SIZE ? rows[PAYOUTS_PAGE_SIZE - 1]!.id : null,
  };
}

/**
 * Mutabakat. Jeton defteri kendi içinde ve kazanç kayıtlarıyla tutmalı:
 * 1. Her cüzdanın bakiyesi = o cüzdanın hareket toplamı.
 * 2. Okur harcaması = yazar kazancı brütü + premium alımları.
 * 3. Platform geliri = kazanç payı + premium; yazar payı = net.
 */
export async function getReconciliation() {
  const [byKind, wallets, perWallet, earnings, premium, payouts] =
    await Promise.all([
      db.walletTx.groupBy({ by: ["kind"], _sum: { amount: true } }),
      db.wallet.findMany({ select: { userId: true, balance: true } }),
      db.walletTx.groupBy({ by: ["userId"], _sum: { amount: true } }),
      db.authorEarning.aggregate({
        _sum: { gross: true, fee: true, net: true },
      }),
      db.premiumPurchase.aggregate({ _sum: { price: true } }),
      db.payout.groupBy({ by: ["status"], _sum: { amount: true } }),
    ]);
  const kind = (k: WalletTxKind) =>
    byKind.find((group) => group.kind === k)?._sum.amount ?? 0;
  const payout = (statuses: PayoutStatus[]) =>
    payouts
      .filter((group) => statuses.includes(group.status))
      .reduce((total, group) => total + (group._sum.amount ?? 0), 0);

  const txByUser = new Map(
    perWallet.map((group) => [group.userId, group._sum.amount ?? 0]),
  );
  const mismatchedWallets = wallets.filter(
    (wallet) => wallet.balance !== (txByUser.get(wallet.userId) ?? 0),
  ).length;
  const balances = wallets.reduce((total, wallet) => total + wallet.balance, 0);

  const spent = -kind(WalletTxKind.SPEND);
  const gross = earnings._sum.gross ?? 0;
  const fee = earnings._sum.fee ?? 0;
  const net = earnings._sum.net ?? 0;
  const premiumTotal = premium._sum.price ?? 0;
  const paid = payout([PayoutStatus.PAID]);
  const open = payout(OPEN);

  return {
    purchased: kind(WalletTxKind.PURCHASE),
    // İade yokken "-0" yazılmasın diye çıkarma.
    refunded: 0 - kind(WalletTxKind.REFUND),
    adjusted: kind(WalletTxKind.ADJUSTMENT),
    spent,
    balances,
    mismatchedWallets,
    earningsGross: gross,
    premium: premiumTotal,
    platformRevenue: fee + premiumTotal,
    authorShare: net,
    paid,
    open,
    owed: net - paid - open,
    checks: {
      walletsMatch: mismatchedWallets === 0,
      spendMatches: spent === gross + premiumTotal,
    },
  };
}
