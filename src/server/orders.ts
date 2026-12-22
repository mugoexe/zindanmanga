import { Prisma } from "@/generated/prisma/client";
import { OrderStatus } from "@/generated/prisma/enums";
import { couponProblem } from "@/lib/coupon";
import { db } from "@/lib/db";
import { log } from "@/lib/log";
import type { PaymentItem, PaymentResult } from "@/lib/payments/iyzico";
import { orderAmounts } from "@/lib/money";
import { TERMS_VERSION } from "@/lib/orders";
import { shippingKurus } from "@/lib/shipping";
import { mailOrder } from "@/server/order-mail";
import { failure, type ActionResult } from "@/server/result";
import { publicProductFilter } from "@/server/shop";

// Sipariş verme ve ödeme sonucu. Tutar, stok ve kupon burada, tek veritabanı
// işleminde yeniden hesaplanır; istemciden gelen hiçbir tutara güvenilmez.
// Stok koşullu azaltmayla ayrılır ("stok >= adet" ise düş): aynı anda gelen
// iki sipariş son ürünü ikisi birden alamaz.

/** Ödenmeyen sipariş bu sürenin sonunda iptal edilir; iyzico formu 30 dakika açık. */
export const PENDING_MINUTES = 40;

class OrderProblem extends Error {
  constructor(
    readonly code: "CART_CHANGED" | "COUPON_INVALID" | "PRICE_CHANGED",
  ) {
    super(code);
  }
}

export type PlacedOrder = {
  id: string;
  number: number;
  totalKurus: number;
  shippingKurus: number;
  discountKurus: number;
  contactEmail: string;
  items: {
    variantId: string | null;
    productName: string;
    variantName: string;
    sku: string;
    unitPriceKurus: number;
    quantity: number;
  }[];
  address: {
    fullName: string;
    phone: string;
    city: string;
    district: string;
    line: string;
    postalCode: string | null;
  };
};

/**
 * Sepetten sipariş oluşturur, stok ve kuponu ayırır. Okurun önceki ödenmemiş
 * siparişleri iptal edilir ki tuttukları stok yeni siparişe engel olmasın.
 * `expectedTotalKurus`: okurun ekranda gördüğü toplam; farklıysa sipariş
 * verilmez, okur yeni tutarı görür.
 */
export async function placeOrder(
  userId: string,
  input: {
    addressId: string;
    coupon?: string;
    expectedTotalKurus: number;
    acceptTerms?: boolean;
  },
  now = new Date(),
): Promise<ActionResult & { order?: PlacedOrder }> {
  const [user, address, cartItems] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { email: true } }),
    db.address.findFirst({
      where: { id: input.addressId, userId },
      select: {
        fullName: true,
        phone: true,
        city: true,
        district: true,
        line: true,
        postalCode: true,
      },
    }),
    db.cartItem.findMany({
      where: { cart: { userId } },
      orderBy: { addedAt: "asc" },
      select: { variantId: true, quantity: true },
    }),
  ]);
  if (!user || !address) return failure(404, "NOT_FOUND");
  if (cartItems.length === 0) return failure(409, "CART_CHANGED");

  const stale = await db.order.findMany({
    where: { userId, status: OrderStatus.PENDING },
    select: { id: true },
  });
  for (const { id } of stale) {
    await releaseOrder(id, "Yeni sipariş verildi");
  }

  const run = () =>
    db.$transaction(
      async (tx) => {
        const variants = await tx.productVariant.findMany({
          where: {
            id: { in: cartItems.map(({ variantId }) => variantId) },
            archivedAt: null,
            product: publicProductFilter,
          },
          select: {
            id: true,
            sku: true,
            name: true,
            priceKurus: true,
            stock: true,
            weightGrams: true,
            product: { select: { name: true } },
          },
        });
        const byId = new Map(variants.map((variant) => [variant.id, variant]));
        const items = cartItems.map(({ variantId, quantity }) => {
          const variant = byId.get(variantId);
          if (!variant || variant.stock < quantity) {
            throw new OrderProblem("CART_CHANGED");
          }
          return { variant, quantity };
        });

        const lines = items.map(({ variant, quantity }) => ({
          unitPriceKurus: variant.priceKurus,
          quantity,
        }));
        const subtotal = lines.reduce(
          (sum, line) => sum + line.unitPriceKurus * line.quantity,
          0,
        );
        const coupon = input.coupon
          ? await tx.coupon.findUnique({ where: { code: input.coupon } })
          : null;
        if (input.coupon) {
          const userUses = coupon
            ? await tx.order.count({
                where: {
                  userId,
                  couponId: coupon.id,
                  status: { not: OrderStatus.CANCELLED },
                },
              })
            : 0;
          if (
            !coupon ||
            couponProblem(coupon, { now, subtotalKurus: subtotal, userUses })
          ) {
            throw new OrderProblem("COUPON_INVALID");
          }
        }
        const grams = items.reduce(
          (sum, { variant, quantity }) => sum + variant.weightGrams * quantity,
          0,
        );
        const withoutShipping = orderAmounts(lines, 0, coupon ?? undefined);
        const amounts = orderAmounts(
          lines,
          shippingKurus(withoutShipping.totalKurus, grams),
          coupon ?? undefined,
        );
        if (amounts.totalKurus !== input.expectedTotalKurus) {
          throw new OrderProblem("PRICE_CHANGED");
        }
        if (amounts.totalKurus <= 0) throw new OrderProblem("COUPON_INVALID");

        for (const { variant, quantity } of items) {
          const { count } = await tx.productVariant.updateMany({
            where: {
              id: variant.id,
              archivedAt: null,
              stock: { gte: quantity },
            },
            data: { stock: { decrement: quantity } },
          });
          if (count !== 1) throw new OrderProblem("CART_CHANGED");
        }
        if (coupon) {
          const { count } = await tx.coupon.updateMany({
            where: {
              id: coupon.id,
              active: true,
              OR: [
                { maxUses: null },
                { usedCount: { lt: tx.coupon.fields.maxUses } },
              ],
            },
            data: { usedCount: { increment: 1 } },
          });
          if (count !== 1) throw new OrderProblem("COUPON_INVALID");
        }

        return tx.order.create({
          data: {
            userId,
            status: OrderStatus.PENDING,
            ...amounts,
            couponId: coupon?.id,
            couponCode: coupon?.code,
            addressSnapshot: address,
            contactEmail: user.email,
            paymentProvider: "iyzico",
            termsAcceptedAt: input.acceptTerms ? now : null,
            termsVersion: input.acceptTerms ? TERMS_VERSION : null,
            expiresAt: new Date(now.getTime() + PENDING_MINUTES * 60_000),
            items: {
              create: items.map(({ variant, quantity }) => ({
                variantId: variant.id,
                productName: variant.product.name,
                variantName: variant.name,
                sku: variant.sku,
                unitPriceKurus: variant.priceKurus,
                quantity,
              })),
            },
            events: { create: { to: OrderStatus.PENDING, actorId: userId } },
          },
          select: {
            id: true,
            number: true,
            totalKurus: true,
            shippingKurus: true,
            discountKurus: true,
            contactEmail: true,
            items: {
              select: {
                variantId: true,
                productName: true,
                variantName: true,
                sku: true,
                unitPriceKurus: true,
                quantity: true,
              },
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

  for (let attempt = 0; ; attempt += 1) {
    try {
      const order = await run();
      return { error: null, order: { ...order, address } };
    } catch (error) {
      if (error instanceof OrderProblem) return failure(409, error.code);
      // Eşzamanlı işlem çakışması: bir kez daha denenir.
      if (
        attempt === 0 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        continue;
      }
      throw error;
    }
  }
}

/** Ödenmemiş siparişi iptal eder; stok ve kupon geri döner. Tekrar çağrılabilir. */
export async function releaseOrder(
  orderId: string,
  note: string,
  actorId?: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.PENDING },
      data: {
        status: OrderStatus.CANCELLED,
        cancelledAt: new Date(),
        expiresAt: null,
      },
    });
    if (count !== 1) return false;
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        couponId: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });
    for (const { variantId, quantity } of order.items) {
      if (!variantId) continue;
      await tx.productVariant.updateMany({
        where: { id: variantId },
        data: { stock: { increment: quantity } },
      });
    }
    if (order.couponId) {
      await tx.coupon.updateMany({
        where: { id: order.couponId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId,
        from: OrderStatus.PENDING,
        to: OrderStatus.CANCELLED,
        actorId,
        note,
      },
    });
    return true;
  });
}

export type PaymentOutcome = PaymentResult;

/**
 * Sağlayıcıdan doğrulanmış sonucu siparişe işler. Aynı sonuç iki kez gelirse
 * (dönüş ve bildirim) ikincisi bir şey değiştirmez.
 */
export async function applyPayment(
  orderId: string,
  outcome: PaymentOutcome,
): Promise<void> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      totalKurus: true,
      items: { select: { variantId: true, quantity: true } },
    },
  });
  if (!order) return;

  if (outcome.kind === "unknown") {
    log.warn("payment.unverified", { orderId, reason: outcome.reason });
    return;
  }
  if (outcome.kind === "failed") {
    if (await releaseOrder(orderId, `Ödeme tamamlanmadı: ${outcome.reason}`)) {
      log.info("payment.failed", { orderId, reason: outcome.reason });
    }
    return;
  }
  if (
    outcome.basketId !== order.id ||
    outcome.conversationId !== order.id ||
    outcome.paidKurus !== order.totalKurus
  ) {
    log.error("payment.mismatch", { orderId, paymentId: outcome.paymentId });
    // Para çekilmiş olabilir: siparişe bir kez iz bırakılır. Satırlar
    // yazılmaz, iade yanlış tutarla kendiliğinden yapılamasın (elle iade).
    await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, paymentRef: null },
        data: { paymentRef: outcome.paymentId },
      });
      if (count !== 1) return;
      await tx.orderEvent.create({
        data: {
          orderId,
          from: order.status,
          to: order.status,
          note: `Ödeme siparişle uyuşmuyor (alınan ${outcome.paidKurus} kuruş, beklenen ${order.totalKurus}): iyzico panelinden kontrol edilip iade edilmeli`,
        },
      });
    });
    return;
  }

  const note = outcome.inReview
    ? "Ödeme alındı, sağlayıcı incelemesinde"
    : null;
  if (order.status === OrderStatus.PENDING) {
    const paid = await db.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, status: OrderStatus.PENDING },
        data: {
          status: OrderStatus.PAID,
          paidAt: new Date(),
          paymentRef: outcome.paymentId,
          paymentItems: outcome.items,
          expiresAt: null,
        },
      });
      if (count !== 1) return false;
      await tx.orderEvent.create({
        data: {
          orderId,
          from: OrderStatus.PENDING,
          to: OrderStatus.PAID,
          note,
        },
      });
      await clearPurchased(tx, order.userId, order.items);
      return true;
    });
    if (!paid) return;
    log.info("payment.paid", { orderId });
    await mailOrder(orderId, "received");
    return;
  }
  if (order.status === OrderStatus.CANCELLED) {
    await revive(order, outcome.paymentId, outcome.items);
  }
}

type Tx = Prisma.TransactionClient;

/** Satın alınan seçenekler sepetten çıkar; sepete sonradan eklenenler kalır. */
async function clearPurchased(
  tx: Tx,
  userId: string,
  items: { variantId: string | null }[],
): Promise<void> {
  const ids = items.flatMap(({ variantId }) => (variantId ? [variantId] : []));
  await tx.cartItem.deleteMany({
    where: { cart: { userId }, variantId: { in: ids } },
  });
}

/**
 * Süresi dolduğu için iptal edilmiş siparişin ödemesi sonradan gelirse: stok
 * yeniden ayrılabiliyorsa sipariş ödenmiş sayılır, yoksa iade için kaydedilir.
 */
async function revive(
  order: {
    id: string;
    userId: string;
    items: { variantId: string | null; quantity: number }[];
  },
  paymentId: string,
  paymentItems: PaymentItem[],
): Promise<void> {
  const already = await db.order.count({ where: { paymentRef: paymentId } });
  if (already > 0) return;
  const revived = await db
    .$transaction(async (tx) => {
      for (const { variantId, quantity } of order.items) {
        if (!variantId) throw new OrderProblem("CART_CHANGED");
        const { count } = await tx.productVariant.updateMany({
          where: { id: variantId, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (count !== 1) throw new OrderProblem("CART_CHANGED");
      }
      // Kupon kullanımı geri sayılmaz: sınır dolmuş olabilir, okur zarar görmez.
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.PAID,
          paidAt: new Date(),
          paymentRef: paymentId,
          paymentItems,
          cancelledAt: null,
        },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          from: OrderStatus.CANCELLED,
          to: OrderStatus.PAID,
          note: "Ödeme iptalden sonra geldi, stok yeniden ayrıldı",
        },
      });
      await clearPurchased(tx, order.userId, order.items);
      return true;
    })
    .catch((error: unknown) => {
      if (error instanceof OrderProblem) return false;
      throw error;
    });
  if (revived) {
    log.warn("payment.revived", { orderId: order.id });
    await mailOrder(order.id, "received");
    return;
  }
  await db.$transaction([
    db.order.update({
      where: { id: order.id },
      data: { paymentRef: paymentId, paymentItems },
    }),
    db.orderEvent.create({
      data: {
        orderId: order.id,
        from: OrderStatus.CANCELLED,
        to: OrderStatus.CANCELLED,
        note: "Ödeme iptalden sonra geldi, stok yok: iade edilmeli",
      },
    }),
  ]);
  log.error("payment.refund_needed", { orderId: order.id, paymentId });
}

export const OWN_ORDER_PAGE_SIZE = 20;

/** Okurun siparişleri; ödeme sayfasında bırakılanlar (bekleyen) da görünür. */
export async function listOwnOrders(userId: string, cursor?: string) {
  const rows = await db.order.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: OWN_ORDER_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor, userId }, skip: 1 } : {}),
    select: {
      id: true,
      number: true,
      status: true,
      totalKurus: true,
      createdAt: true,
      items: { select: { productName: true, quantity: true }, take: 3 },
      _count: { select: { items: true } },
    },
  });
  return {
    orders: rows.slice(0, OWN_ORDER_PAGE_SIZE),
    next:
      rows.length > OWN_ORDER_PAGE_SIZE
        ? rows[OWN_ORDER_PAGE_SIZE - 1]!.id
        : null,
  };
}

/** Okurun tek siparişi; başkasınınki bulunamaz. İç notlar okura gösterilmez. */
export function getOwnOrder(userId: string, number: number) {
  return db.order.findFirst({
    where: { number, userId },
    select: {
      id: true,
      number: true,
      status: true,
      subtotalKurus: true,
      shippingKurus: true,
      discountKurus: true,
      totalKurus: true,
      couponCode: true,
      addressSnapshot: true,
      createdAt: true,
      refundedKurus: true,
      invoiceNumber: true,
      returns: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, createdAt: true, decisionNote: true },
      },
      items: {
        select: {
          id: true,
          productName: true,
          variantName: true,
          unitPriceKurus: true,
          quantity: true,
        },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: { id: true, to: true, createdAt: true },
      },
      shipments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          carrier: true,
          trackingNo: true,
          shippedAt: true,
          deliveredAt: true,
        },
      },
    },
  });
}
