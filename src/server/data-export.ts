import { db } from "@/lib/db";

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
    follows,
    settings,
    reports,
    appeals,
    decisions,
    addresses,
    cart,
    orders,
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
        twoFactorEnabled: true,
        createdAt: true,
        profile: { select: { bio: true, links: true } },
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
    db.follow.findMany({ where: { userId } }),
    db.notificationSettings.findUnique({ where: { userId } }),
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
  ]);
  return {
    exportedAt: new Date().toISOString(),
    user,
    works,
    comments,
    ratings,
    library,
    progress,
    follows,
    notificationSettings: settings,
    reports,
    appeals,
    moderationDecisions: decisions,
    addresses,
    cart,
    orders,
  };
}
