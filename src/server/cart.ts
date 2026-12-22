import { OrderStatus } from "@/generated/prisma/enums";
import { couponProblem, type CouponProblem } from "@/lib/coupon";
import { db } from "@/lib/db";
import { couponDiscount, orderAmounts, type OrderAmounts } from "@/lib/money";
import { shippingKurus, untilFreeShipping } from "@/lib/shipping";
import {
  CART_MAX_LINES,
  LINE_MAX_QUANTITY,
  type CartLine,
} from "@/lib/validators/cart";
import { failure, success, type ActionResult } from "@/server/result";
import { publicProductFilter } from "@/server/shop";

// Sepet. Misafirin sepeti tarayıcıda, girişli okurunki veritabanında durur;
// ikisi de aynı hesaptan geçer. Tutar her zaman burada, güncel fiyatla
// hesaplanır: istemcinin bildirdiği fiyat yalnızca "fiyat değişti" demek için.

export type CartNotice =
  | { kind: "unavailable"; variantId: string }
  | { kind: "soldOut"; name: string }
  | { kind: "limited"; name: string; quantity: number }
  | { kind: "priceChanged"; name: string; from: number; to: number };

export type QuotedLine = {
  variantId: string;
  productName: string;
  productSlug: string;
  variantName: string;
  imageKey: string | null;
  unitPriceKurus: number;
  quantity: number;
  maxQuantity: number;
};

export type CartQuote = {
  lines: QuotedLine[];
  notices: CartNotice[];
  amounts: OrderAmounts;
  untilFreeShippingKurus: number;
  coupon:
    | { code: string; applied: true }
    | { code: string; applied: false; problem: CouponProblem | "NOT_FOUND" }
    | null;
};

async function loadVariants(ids: string[]) {
  const variants = await db.productVariant.findMany({
    where: {
      id: { in: ids },
      archivedAt: null,
      product: publicProductFilter,
    },
    select: {
      id: true,
      name: true,
      priceKurus: true,
      stock: true,
      weightGrams: true,
      product: {
        select: {
          name: true,
          slug: true,
          images: {
            orderBy: { position: "asc" },
            take: 1,
            select: { key: true },
          },
        },
      },
    },
  });
  return new Map(variants.map((variant) => [variant.id, variant]));
}

async function findCoupon(
  code: string,
  subtotalKurus: number,
  userId?: string,
) {
  const coupon = await db.coupon.findUnique({ where: { code } });
  if (!coupon) return { coupon: null, problem: "NOT_FOUND" as const };
  const userUses = userId
    ? await db.order.count({
        where: {
          userId,
          couponId: coupon.id,
          status: { not: OrderStatus.CANCELLED },
        },
      })
    : 0;
  const problem = couponProblem(coupon, {
    now: new Date(),
    subtotalKurus,
    userUses,
  });
  return { coupon: problem ? null : coupon, problem };
}

/** Sepet satırlarını güncel fiyat ve stokla hesaplar. Yazmaz. */
export async function quoteCart(
  input: CartLine[],
  couponCode?: string,
  userId?: string,
): Promise<CartQuote> {
  const lines = input.slice(0, CART_MAX_LINES);
  const variants = await loadVariants(lines.map(({ variantId }) => variantId));
  const quoted: QuotedLine[] = [];
  const notices: CartNotice[] = [];
  let grams = 0;

  for (const line of lines) {
    const variant = variants.get(line.variantId);
    if (!variant) {
      notices.push({ kind: "unavailable", variantId: line.variantId });
      continue;
    }
    const name = `${variant.product.name} (${variant.name})`;
    if (variant.stock <= 0) {
      notices.push({ kind: "soldOut", name });
      continue;
    }
    const maxQuantity = Math.min(variant.stock, LINE_MAX_QUANTITY);
    const quantity = Math.min(line.quantity, maxQuantity);
    if (quantity < line.quantity) {
      notices.push({ kind: "limited", name, quantity });
    }
    if (
      line.seenPriceKurus !== undefined &&
      line.seenPriceKurus !== variant.priceKurus
    ) {
      notices.push({
        kind: "priceChanged",
        name,
        from: line.seenPriceKurus,
        to: variant.priceKurus,
      });
    }
    grams += variant.weightGrams * quantity;
    quoted.push({
      variantId: variant.id,
      productName: variant.product.name,
      productSlug: variant.product.slug,
      variantName: variant.name,
      imageKey: variant.product.images[0]?.key ?? null,
      unitPriceKurus: variant.priceKurus,
      quantity,
      maxQuantity,
    });
  }

  const subtotalKurus = quoted.reduce(
    (sum, line) => sum + line.unitPriceKurus * line.quantity,
    0,
  );
  const found = couponCode
    ? await findCoupon(couponCode, subtotalKurus, userId)
    : null;
  const discount = found?.coupon
    ? couponDiscount(subtotalKurus, found.coupon)
    : 0;
  const payable = subtotalKurus - discount;
  const amounts = orderAmounts(
    quoted,
    shippingKurus(payable, grams),
    found?.coupon ?? undefined,
  );
  return {
    lines: quoted,
    notices,
    amounts,
    untilFreeShippingKurus: payable > 0 ? untilFreeShipping(payable) : 0,
    coupon:
      couponCode && found
        ? found.coupon
          ? { code: couponCode, applied: true }
          : { code: couponCode, applied: false, problem: found.problem! }
        : null,
  };
}

const ownItems = (userId: string) => ({ cart: { userId } });

/**
 * Girişli okurun sepeti. Hesaplanan durum sepete geri yazılır: satıştan
 * kalkan çıkar, adet stoğa iner, görülen fiyat güncellenir. Uyarılar bir kez
 * gösterilir.
 */
export async function loadCart(
  userId: string,
  couponCode?: string,
): Promise<CartQuote> {
  const items = await db.cartItem.findMany({
    where: ownItems(userId),
    orderBy: { addedAt: "asc" },
    select: { variantId: true, quantity: true, seenPriceKurus: true },
  });
  const quote = await quoteCart(items, couponCode, userId);
  const kept = new Map(quote.lines.map((line) => [line.variantId, line]));
  const writes = items.flatMap((item) => {
    const line = kept.get(item.variantId);
    if (!line) {
      return [
        db.cartItem.deleteMany({
          where: { ...ownItems(userId), variantId: item.variantId },
        }),
      ];
    }
    if (
      line.quantity === item.quantity &&
      line.unitPriceKurus === item.seenPriceKurus
    ) {
      return [];
    }
    return [
      db.cartItem.updateMany({
        where: { ...ownItems(userId), variantId: item.variantId },
        data: { quantity: line.quantity, seenPriceKurus: line.unitPriceKurus },
      }),
    ];
  });
  if (writes.length > 0) await db.$transaction(writes);
  return quote;
}

/** Eklenen adet mevcutla toplanır, stoğa ve 99'a indirilir. */
export async function addToCart(
  userId: string,
  variantId: string,
  quantity: number,
): Promise<ActionResult & { quantity?: number }> {
  const variants = await loadVariants([variantId]);
  const variant = variants.get(variantId);
  if (!variant) return failure(404, "NOT_FOUND");
  if (variant.stock <= 0) return failure(409, "OUT_OF_STOCK");

  const cart = await db.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    select: { id: true, _count: { select: { items: true } } },
  });
  const existing = await db.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
    select: { quantity: true },
  });
  if (!existing && cart._count.items >= CART_MAX_LINES) {
    return failure(409, "CART_FULL");
  }
  const next = Math.min(
    (existing?.quantity ?? 0) + quantity,
    variant.stock,
    LINE_MAX_QUANTITY,
  );
  await db.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
    create: {
      cartId: cart.id,
      variantId,
      quantity: next,
      seenPriceKurus: variant.priceKurus,
    },
    update: { quantity: next, seenPriceKurus: variant.priceKurus },
  });
  return { ...success, quantity: next };
}

/** 0 sepetten çıkarır. Adet stoğu aşarsa stoğa iner (sepet açılınca söylenir). */
export async function setCartQuantity(
  userId: string,
  variantId: string,
  quantity: number,
): Promise<ActionResult> {
  if (quantity === 0) {
    await db.cartItem.deleteMany({ where: { ...ownItems(userId), variantId } });
    return success;
  }
  const { count } = await db.cartItem.updateMany({
    where: { ...ownItems(userId), variantId },
    data: { quantity },
  });
  return count ? success : failure(404, "NOT_FOUND");
}

/** Girişte misafir sepeti hesaba eklenir; satışta olmayan satır atlanır. */
export async function mergeGuestCart(
  userId: string,
  lines: CartLine[],
): Promise<void> {
  for (const line of lines.slice(0, CART_MAX_LINES)) {
    await addToCart(userId, line.variantId, line.quantity);
  }
}
