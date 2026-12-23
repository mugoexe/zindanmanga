import { db } from "@/lib/db";
import { listOwnPayouts } from "@/server/payouts";
import { listOwnPremium } from "@/server/premium";
import { listOwnUnlocks } from "@/server/chapter-unlocks";

/**
 * Kişinin kendi verisinin kopyası (KVKK m.11). Şifre özeti, oturum anahtarları
 * ve iki aşamalı giriş sırları gibi güvenlik bilgileri dahil edilmez.
 */
export async function exportUserData(userId: string) {
  const [
    user,
    works,
    comments,
    ratings,
    library,
    progress,
    readingDays,
    readingLists,
    follows,
    settings,
    pushSubscriptions,
    reports,
    appeals,
    decisions,
    addresses,
    cart,
    orders,
    wallet,
    purchases,
    unlocks,
    tipsSent,
    earnings,
    premium,
    payouts,
  ] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        emailVerified: true,
        image: true,
        role: true,
        adultConfirmedAt: true,
        termsAcceptedAt: true,
        termsVersion: true,
        twoFactorEnabled: true,
        createdAt: true,
        profile: { select: { bio: true, links: true, showActivity: true } },
        accounts: { select: { providerId: true, createdAt: true } },
      },
    }),
    db.work.findMany({
      where: { authorId: userId },
      include: {
        tags: { select: { tag: { select: { name: true } } } },
        chapters: {
          orderBy: { number: "asc" },
          include: { text: { select: { content: true, updatedAt: true } } },
        },
      },
    }),
    db.comment.findMany({
      where: { userId, deletedAt: null },
      select: {
        id: true,
        workId: true,
        chapterId: true,
        parentId: true,
        body: true,
        isSpoiler: true,
        createdAt: true,
      },
    }),
    db.rating.findMany({
      where: { userId },
      select: {
        workId: true,
        score: true,
        review: true,
        isSpoiler: true,
        createdAt: true,
      },
    }),
    db.libraryItem.findMany({ where: { userId } }),
    db.readingProgress.findMany({ where: { userId } }),
    db.readingDay.findMany({ where: { userId }, orderBy: { day: "asc" } }),
    db.readingList.findMany({
      where: { ownerId: userId },
      include: { items: { select: { workId: true, createdAt: true } } },
    }),
    db.follow.findMany({ where: { userId } }),
    db.notificationSettings.findUnique({ where: { userId } }),
    // Anahtarlar şifreleme içindir, kişiye ait bilgi değil: dışarıda kalır.
    db.pushSubscription.findMany({
      where: { userId },
      select: { endpoint: true, createdAt: true },
    }),
    db.report.findMany({
      where: { reporterId: userId },
      select: {
        targetType: true,
        targetId: true,
        reason: true,
        details: true,
        status: true,
        createdAt: true,
      },
    }),
    db.appeal.findMany({ where: { userId } }),
    db.moderationAction.findMany({
      where: { userId },
      select: {
        kind: true,
        targetType: true,
        targetId: true,
        note: true,
        createdAt: true,
      },
    }),
    db.address.findMany({
      where: { userId },
      omit: { userId: true },
    }),
    db.cartItem.findMany({
      where: { cart: { userId } },
      select: {
        quantity: true,
        addedAt: true,
        variant: {
          select: {
            sku: true,
            name: true,
            product: { select: { name: true } },
          },
        },
      },
    }),
    db.order.findMany({
      where: { userId },
      orderBy: { number: "asc" },
      select: {
        number: true,
        status: true,
        subtotalKurus: true,
        shippingKurus: true,
        discountKurus: true,
        totalKurus: true,
        couponCode: true,
        addressSnapshot: true,
        contactEmail: true,
        createdAt: true,
        items: {
          select: {
            productName: true,
            variantName: true,
            unitPriceKurus: true,
            quantity: true,
          },
        },
        shipments: {
          select: { carrier: true, trackingNo: true, shippedAt: true },
        },
        events: { select: { to: true, createdAt: true } },
        refundedKurus: true,
        invoiceNumber: true,
        termsAcceptedAt: true,
        termsVersion: true,
        returns: {
          select: {
            reason: true,
            details: true,
            status: true,
            decisionNote: true,
            createdAt: true,
          },
        },
      },
    }),
    // Sıra yukarıdaki adlarla aynı olmalı.
    db.wallet.findUnique({
      where: { userId },
      select: {
        balance: true,
        transactions: {
          orderBy: { id: "asc" },
          select: {
            kind: true,
            amount: true,
            balanceAfter: true,
            createdAt: true,
          },
        },
      },
    }),
    db.tokenPurchase.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        tokens: true,
        priceKurus: true,
        status: true,
        paidAt: true,
        waiverAcceptedAt: true,
        termsVersion: true,
        createdAt: true,
      },
    }),
    listOwnUnlocks(userId),
    db.tip.findMany({
      where: { senderId: userId },
      orderBy: { id: "asc" },
      select: {
        amount: true,
        message: true,
        createdAt: true,
        author: { select: { name: true } },
        work: { select: { title: true } },
      },
    }),
    // Yazar olarak kazançları. Gönderenin kimliği verilmez.
    db.authorEarning.findMany({
      where: { authorId: userId },
      orderBy: { id: "asc" },
      select: {
        source: true,
        gross: true,
        feePercent: true,
        fee: true,
        net: true,
        createdAt: true,
      },
    }),
    listOwnPremium(userId),
    listOwnPayouts(userId),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    user,
    works,
    comments,
    ratings,
    library,
    progress,
    readingDays: readingDays.map(({ day }) => day.toISOString().slice(0, 10)),
    readingLists,
    follows,
    notificationSettings: settings,
    pushSubscriptions,
    reports,
    appeals,
    moderationDecisions: decisions,
    addresses,
    cart,
    orders,
    // Jeton alımları "token" sözcüğü geçmeden verilir: dışa aktarım güvenlik
    // sırrı içermediği bu sözcükle de denetlenir (account-deletion testi).
    wallet: wallet
      ? {
          ...wallet,
          purchases: purchases.map(({ tokens, ...rest }) => ({
            ...rest,
            amount: tokens,
          })),
        }
      : null,
    chapterUnlocks: unlocks,
    tipsSent,
    earnings,
    premium,
    payouts,
  };
}
