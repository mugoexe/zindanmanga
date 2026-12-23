import type { Prisma } from "@/generated/prisma/client";
import { WalletTxKind } from "@/generated/prisma/enums";
import { db } from "@/lib/db";

// Jeton cüzdanı. Bakiye yalnızca burada, hareket kaydıyla aynı işlemde
// değişir; böylece bakiye her an hareketlerin toplamına eşittir. Hareket
// anahtarı tekildir: aynı ödeme ya da aynı harcama ikinci kez yazılamaz.

type Tx = Prisma.TransactionClient;

export const WALLET_PAGE_SIZE = 20;

export type WalletChange =
  | { ok: true; balance: number }
  | { ok: false; reason: "INSUFFICIENT" | "DUPLICATE" };

const isDuplicate = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2002";

/** Jeton yükler (işlem içinde). Anahtar daha önce kullanıldıysa hata fırlar. */
export async function creditTokens(
  tx: Tx,
  input: {
    userId: string;
    amount: number;
    kind: WalletTxKind;
    key: string;
    purchaseId?: string;
  },
): Promise<number> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Yükleme tutarı pozitif tam sayı olmalı");
  }
  const wallet = await tx.wallet.upsert({
    where: { userId: input.userId },
    create: { userId: input.userId, balance: input.amount },
    update: { balance: { increment: input.amount } },
    select: { balance: true },
  });
  await tx.walletTx.create({
    data: {
      userId: input.userId,
      kind: input.kind,
      amount: input.amount,
      balanceAfter: wallet.balance,
      key: input.key,
      purchaseId: input.purchaseId,
    },
  });
  return wallet.balance;
}

/**
 * Jeton harcar. Bakiye yetmezse ya da aynı anahtarla harcama zaten yapıldıysa
 * hiçbir şey değişmez. Eşzamanlı harcamalar satır kilidiyle sıraya girer.
 * `then`, harcamanın karşılığını (ör. bölüm açma kaydı) aynı işlemde yazar:
 * biri başarısız olursa ikisi de geri alınır.
 */
export async function spendTokens(input: {
  userId: string;
  amount: number;
  key: string;
  then?: (tx: Tx, walletTxId: string) => Promise<void>;
}): Promise<WalletChange> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Harcama tutarı pozitif tam sayı olmalı");
  }
  try {
    return await db.$transaction(async (tx) => {
      const { count } = await tx.wallet.updateMany({
        where: { userId: input.userId, balance: { gte: input.amount } },
        data: { balance: { decrement: input.amount } },
      });
      if (count !== 1) return { ok: false, reason: "INSUFFICIENT" } as const;
      // Satır bu işlemde kilitli: okunan bakiye az önce yazılandır.
      const { balance } = await tx.wallet.findUniqueOrThrow({
        where: { userId: input.userId },
        select: { balance: true },
      });
      const { id } = await tx.walletTx.create({
        data: {
          userId: input.userId,
          kind: WalletTxKind.SPEND,
          amount: -input.amount,
          balanceAfter: balance,
          key: input.key,
        },
        select: { id: true },
      });
      await input.then?.(tx, id);
      return { ok: true, balance } as const;
    });
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, reason: "DUPLICATE" };
    throw error;
  }
}

export async function getBalance(userId: string): Promise<number> {
  const wallet = await db.wallet.findUnique({
    where: { userId },
    select: { balance: true },
  });
  return wallet?.balance ?? 0;
}

/** Okurun hareketleri, yeniden eskiye (kimlik zamana göre sıralı, uuid7). */
export async function listWalletTx(userId: string, cursor?: string) {
  const rows = await db.walletTx.findMany({
    where: { userId },
    orderBy: { id: "desc" },
    take: WALLET_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor, userId }, skip: 1 } : {}),
    select: {
      id: true,
      kind: true,
      amount: true,
      balanceAfter: true,
      createdAt: true,
      purchase: { select: { priceKurus: true } },
      tip: { select: { author: { select: { name: true } } } },
      // Bölüm silinmişse açma kaydı da gider, hareket kalır.
      unlock: {
        select: {
          chapter: {
            select: { number: true, work: { select: { title: true } } },
          },
        },
      },
    },
  });
  return {
    items: rows.slice(0, WALLET_PAGE_SIZE),
    next:
      rows.length > WALLET_PAGE_SIZE ? rows[WALLET_PAGE_SIZE - 1]!.id : null,
  };
}
