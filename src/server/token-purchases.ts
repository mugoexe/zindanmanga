import { TokenPurchaseStatus, WalletTxKind } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import { formatKurus } from "@/lib/money";
import {
  initializeCheckout,
  retrieveCheckout,
  type PaymentResult,
} from "@/lib/payments/iyzico";
import {
  findPack,
  PURCHASE_PENDING_MINUTES,
  WALLET_TERMS_VERSION,
} from "@/lib/tokens";
import tr from "@/messages/tr.json";
import { listAddresses } from "@/server/addresses";
import { config, splitName, UNKNOWN_IDENTITY } from "@/server/payments";
import { failure, type ActionResult } from "@/server/result";
import { creditTokens } from "@/server/wallet";

// Jeton paketi satın alma. Ödeme iyzico'nun sayfasında; jeton yalnızca ödeme
// iyzico'ya sorulup doğrulanınca, bir kez yüklenir (satın alma kimliği hareket
// anahtarıdır). Dijital içerik anında teslim edildiği için cayma hakkı
// istisnası okurdan açıkça onaylanır ve onay zamanı saklanır.

export const TOKEN_CALLBACK_PATH = "/api/cuzdan/iyzico/donus";

const purchaseKey = (id: string) => `purchase:${id}`;

export async function startTokenPurchase(
  user: { id: string; email: string },
  input: { packId: string; acceptWaiver: boolean },
  ip: string,
  now = new Date(),
): Promise<ActionResult & { url?: string }> {
  const pack = findPack(input.packId);
  if (!pack) return failure(400, "INVALID_INPUT");
  if (!input.acceptWaiver) return failure(400, "WAIVER_REQUIRED");
  const iyzico = config();
  if (!iyzico) return failure(503, "TOKEN_PAYMENT_FAILED");
  // iyzico fatura adresi ister: okurun varsayılan adresi kullanılır.
  const address = (await listAddresses(user.id))[0];
  if (!address) return failure(400, "ADDRESS_REQUIRED");

  const purchase = await db.tokenPurchase.create({
    data: {
      userId: user.id,
      packId: pack.id,
      tokens: pack.tokens,
      priceKurus: pack.priceKurus,
      contactEmail: user.email,
      expiresAt: new Date(now.getTime() + PURCHASE_PENDING_MINUTES * 60_000),
      waiverAcceptedAt: now,
      termsVersion: WALLET_TERMS_VERSION,
    },
    select: { id: true },
  });
  const fullAddress = `${address.line}, ${address.district}`;
  const cancel = (reason: string) =>
    db.tokenPurchase
      .updateMany({
        where: { id: purchase.id, status: TokenPurchaseStatus.PENDING },
        data: {
          status: TokenPurchaseStatus.CANCELLED,
          cancelledAt: new Date(),
          expiresAt: null,
        },
      })
      .then(() =>
        log.warn("tokens.initialize_failed", {
          purchaseId: purchase.id,
          reason,
        }),
      );
  try {
    const result = await initializeCheckout(iyzico, {
      conversationId: purchase.id,
      basketId: purchase.id,
      priceKurus: pack.priceKurus,
      callbackUrl: new URL(TOKEN_CALLBACK_PATH, env.AUTH_URL).toString(),
      buyer: {
        id: user.id,
        ...splitName(address.fullName),
        email: user.email,
        gsmNumber: `+9${address.phone}`,
        identityNumber: UNKNOWN_IDENTITY,
        ip,
        address: fullAddress,
        city: address.city,
      },
      address: {
        contactName: address.fullName,
        city: address.city,
        address: fullAddress,
        zipCode: address.postalCode ?? undefined,
      },
      items: [
        {
          id: pack.id,
          name: tr.wallet.packName.replace("{tokens}", String(pack.tokens)),
          category: tr.wallet.category,
          priceKurus: pack.priceKurus,
          virtual: true,
        },
      ],
    });
    if (!result.ok) {
      await cancel(result.reason);
      return failure(502, "TOKEN_PAYMENT_FAILED");
    }
    await db.tokenPurchase.updateMany({
      where: { id: purchase.id, status: TokenPurchaseStatus.PENDING },
      data: { paymentToken: result.token },
    });
    return { error: null, url: result.paymentPageUrl };
  } catch (error) {
    await cancel(String(error));
    return failure(502, "TOKEN_PAYMENT_FAILED");
  }
}

/** Dönüş, bildirim ve süre aşımı işi buradan sorar. Bulunamazsa null. */
export async function confirmTokenPurchase(
  token: string,
): Promise<{ purchaseId: string } | null> {
  const iyzico = config();
  const purchase = await db.tokenPurchase.findUnique({
    where: { paymentToken: token },
    select: { id: true, status: true },
  });
  if (!iyzico || !purchase) return null;
  if (purchase.status === TokenPurchaseStatus.PAID) {
    return { purchaseId: purchase.id };
  }
  const outcome = await retrieveCheckout(iyzico, token, purchase.id);
  await applyTokenPayment(purchase.id, outcome);
  return { purchaseId: purchase.id };
}

export async function applyTokenPayment(
  purchaseId: string,
  outcome: PaymentResult,
): Promise<void> {
  const purchase = await db.tokenPurchase.findUnique({
    where: { id: purchaseId },
    select: {
      id: true,
      userId: true,
      status: true,
      tokens: true,
      priceKurus: true,
      paymentRef: true,
    },
  });
  if (!purchase || purchase.status === TokenPurchaseStatus.PAID) return;
  if (outcome.kind === "unknown") {
    log.warn("tokens.unverified", { purchaseId, reason: outcome.reason });
    return;
  }
  if (outcome.kind === "failed") {
    const { count } = await db.tokenPurchase.updateMany({
      where: { id: purchaseId, status: TokenPurchaseStatus.PENDING },
      data: {
        status: TokenPurchaseStatus.CANCELLED,
        cancelledAt: new Date(),
        expiresAt: null,
      },
    });
    if (count === 1) {
      log.info("tokens.payment_failed", { purchaseId, reason: outcome.reason });
    }
    return;
  }
  if (
    outcome.basketId !== purchase.id ||
    outcome.conversationId !== purchase.id ||
    outcome.paidKurus !== purchase.priceKurus
  ) {
    // Para çekilmiş olabilir: ödeme numarası bir kez kaydedilir, jeton
    // yüklenmez; iyzico panelinden kontrol edilip elle iade edilir.
    log.error("tokens.payment_mismatch", {
      purchaseId,
      paymentId: outcome.paymentId,
    });
    await db.tokenPurchase.updateMany({
      where: { id: purchaseId, paymentRef: null },
      data: { paymentRef: outcome.paymentId },
    });
    return;
  }
  // İptal edilmiş (süresi dolmuş) satın almaya sonradan gelen ödeme de
  // yüklenir: dijital üründe stok yok.
  const credited = await db.$transaction(async (tx) => {
    const { count } = await tx.tokenPurchase.updateMany({
      where: {
        id: purchaseId,
        status: {
          in: [TokenPurchaseStatus.PENDING, TokenPurchaseStatus.CANCELLED],
        },
      },
      data: {
        status: TokenPurchaseStatus.PAID,
        paidAt: new Date(),
        paymentRef: outcome.paymentId,
        expiresAt: null,
        cancelledAt: null,
      },
    });
    if (count !== 1) return null;
    return creditTokens(tx, {
      userId: purchase.userId,
      amount: purchase.tokens,
      kind: WalletTxKind.PURCHASE,
      key: purchaseKey(purchase.id),
      purchaseId: purchase.id,
    });
  });
  if (credited === null) return;
  log.info("tokens.credited", { purchaseId, tokens: purchase.tokens });
  await mailPurchase(purchase.id);
}

/** Süresi dolan satın almalar: önce sonuç sorulur, ödenmemişse iptal. */
export async function expirePendingPurchases(now: Date): Promise<number> {
  const due = await db.tokenPurchase.findMany({
    where: { status: TokenPurchaseStatus.PENDING, expiresAt: { lt: now } },
    select: { id: true, paymentToken: true },
    orderBy: { expiresAt: "asc" },
    take: 50,
  });
  let cancelled = 0;
  for (const purchase of due) {
    // iyzico "ödenmedi" derse satın alma bu sorguda iptal edilir.
    if (purchase.paymentToken)
      await confirmTokenPurchase(purchase.paymentToken);
    await db.tokenPurchase.updateMany({
      where: { id: purchase.id, status: TokenPurchaseStatus.PENDING },
      data: {
        status: TokenPurchaseStatus.CANCELLED,
        cancelledAt: now,
        expiresAt: null,
      },
    });
    const after = await db.tokenPurchase.findUnique({
      where: { id: purchase.id },
      select: { status: true },
    });
    if (after?.status === TokenPurchaseStatus.CANCELLED) cancelled += 1;
  }
  return cancelled;
}

/** Satın alma onayı e-postası (yönetmelik: sözleşme teyidi kalıcı veri saklayıcıyla). */
async function mailPurchase(purchaseId: string): Promise<void> {
  const purchase = await db.tokenPurchase.findUnique({
    where: { id: purchaseId },
    select: {
      contactEmail: true,
      tokens: true,
      priceKurus: true,
      paidAt: true,
      waiverAcceptedAt: true,
    },
  });
  if (!purchase) return;
  const t = tr.mail.tokens;
  const values: Record<string, string> = {
    tokens: String(purchase.tokens),
    price: formatKurus(purchase.priceKurus),
    link: new URL("/hesap/cuzdan", env.AUTH_URL).toString(),
  };
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
  try {
    await sendMail({
      to: purchase.contactEmail,
      subject: fill(t.subject),
      text: fill(t.body),
    });
  } catch (error) {
    log.error("tokens.mail_failed", { purchaseId, error });
  }
}

/** Dönüş sonrası gösterilecek sonuç; başkasının satın alması bulunamaz. */
export function getOwnPurchase(userId: string, id: string) {
  return db.tokenPurchase.findFirst({
    where: { id, userId },
    select: { status: true, tokens: true },
  });
}
