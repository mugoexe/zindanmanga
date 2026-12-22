"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  quoteCartAction,
  setCartQuantityAction,
} from "@/app/(public)/sepet/actions";
import { formErrorMessage } from "@/components/forms/form-error";
import {
  readCoupon,
  readGuestCart,
  writeCoupon,
  writeGuestCart,
} from "@/components/shop/guest-cart";
import { ProductPicture } from "@/components/shop/product-picture";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatKurus } from "@/lib/money";
import { signInPath } from "@/lib/next-path";
import { couponCodeSchema } from "@/lib/validators/cart";
import tr from "@/messages/tr.json";
import type { CartNotice, CartQuote, QuotedLine } from "@/server/cart";

const t = tr.cart;

function noticeText(notice: CartNotice): string {
  switch (notice.kind) {
    case "unavailable":
      return t.notices.unavailable;
    case "soldOut":
      return t.notices.soldOut.replace("{name}", () => notice.name);
    case "limited":
      return t.notices.limited
        .replace("{name}", () => notice.name)
        .replace("{quantity}", String(notice.quantity));
    case "priceChanged":
      return t.notices.priceChanged
        .replace("{name}", () => notice.name)
        .replace("{from}", formatKurus(notice.from))
        .replace("{to}", formatKurus(notice.to));
  }
}

/**
 * Sepet. Tutarı her değişiklikte sunucu hesaplar; burada yalnızca gösterilir.
 * Misafirde satırlar tarayıcıda, girişli okurda veritabanında tutulur.
 */
export function CartView({
  signedIn,
  checkoutEnabled,
}: {
  signedIn: boolean;
  checkoutEnabled: boolean;
}) {
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [busy, startTransition] = useTransition();
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState<string | null>(null);
  const request = useRef(0);

  /** Sepeti hesaplatır. Yalnızca son isteğin sonucu gösterilir. */
  const load = useCallback(
    async (coupon: string | undefined) => {
      const id = ++request.current;
      try {
        const result = await quoteCartAction({
          lines: signedIn ? undefined : readGuestCart(),
          coupon,
        });
        if (id !== request.current) return;
        if (result.error || !result.quote) {
          toast.error(formErrorMessage(result.error ?? { status: 500 }));
          return;
        }
        const next = result.quote;
        if (!signedIn) {
          // Misafir sepeti hesaplanan hâliyle yeniden yazılır: uyarı bir kez.
          writeGuestCart(
            next.lines.map((line) => ({
              variantId: line.variantId,
              quantity: line.quantity,
              seenPriceKurus: line.unitPriceKurus,
            })),
          );
        }
        if (next.coupon && !next.coupon.applied) {
          writeCoupon(undefined);
          setCouponError(t.couponProblems[next.coupon.problem]);
        }
        setNotices(next.notices.map(noticeText));
        setQuote(next);
      } catch {
        if (id === request.current) toast.error(tr.auth.errors.generic);
      }
    },
    [signedIn],
  );

  const refresh = useCallback(
    (coupon = readCoupon()) => startTransition(() => load(coupon)),
    [load],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  function setQuantity(line: QuotedLine, quantity: number) {
    startTransition(async () => {
      if (signedIn) {
        const result = await setCartQuantityAction({
          variantId: line.variantId,
          quantity,
        }).catch(() => ({ error: { status: 500 } }));
        if (result.error) {
          toast.error(formErrorMessage(result.error));
          return;
        }
      } else {
        const lines = readGuestCart();
        writeGuestCart(
          quantity === 0
            ? lines.filter((item) => item.variantId !== line.variantId)
            : lines.map((item) =>
                item.variantId === line.variantId
                  ? { ...item, quantity }
                  : item,
              ),
        );
      }
      await load(readCoupon());
    });
  }

  function applyCoupon(event: React.FormEvent) {
    event.preventDefault();
    const code = couponCodeSchema.safeParse(couponInput);
    if (!code.success) {
      setCouponError(t.couponInvalid);
      return;
    }
    setCouponError(null);
    writeCoupon(code.data);
    refresh(code.data);
  }

  function removeCoupon() {
    writeCoupon(undefined);
    setCouponError(null);
    refresh(undefined);
  }

  if (!quote) {
    return (
      <p role="status" className="mt-8 text-muted-foreground">
        {t.loading}
      </p>
    );
  }

  const noticeList =
    notices.length > 0 ? (
      <ul
        role="status"
        className="mt-6 space-y-1 rounded-md border border-border bg-muted/50 p-4 text-sm"
      >
        {notices.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    ) : null;

  if (quote.lines.length === 0) {
    return (
      <>
        {noticeList}
        <div className="mt-8 grid justify-items-start gap-3">
          <p className="text-lg font-medium">{t.empty}</p>
          <p className="text-muted-foreground">{t.emptyLead}</p>
          <ButtonLink href="/magaza">{t.toShop}</ButtonLink>
        </div>
      </>
    );
  }

  const { amounts } = quote;
  const appliedCode = quote.coupon?.applied ? quote.coupon.code : null;

  return (
    <>
      {noticeList}
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <section aria-label={t.items}>
          <ul className="divide-y divide-border border-y border-border">
            {quote.lines.map((line) => (
              <CartRow
                key={line.variantId}
                line={line}
                busy={busy}
                onChange={(quantity) => setQuantity(line, quantity)}
              />
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="cart-summary"
          className="grid content-start gap-4 rounded-lg border border-border p-5"
        >
          <h2 id="cart-summary" className="text-lg font-semibold">
            {t.summary}
          </h2>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt>{t.subtotal}</dt>
            <dd className="text-right tabular-nums">
              {formatKurus(amounts.subtotalKurus)}
            </dd>
            {appliedCode ? (
              <>
                <dt>{t.discount.replace("{code}", () => appliedCode)}</dt>
                <dd className="text-right tabular-nums">
                  −{formatKurus(amounts.discountKurus)}
                </dd>
              </>
            ) : null}
            <dt>{t.shipping}</dt>
            <dd className="text-right tabular-nums">
              {amounts.shippingKurus === 0
                ? t.freeShipping
                : formatKurus(amounts.shippingKurus)}
            </dd>
            <dt className="border-t border-border pt-2 text-base font-semibold">
              {t.total}
            </dt>
            <dd
              className="border-t border-border pt-2 text-right text-base font-semibold tabular-nums"
              aria-live="polite"
            >
              {formatKurus(amounts.totalKurus)}
            </dd>
          </dl>
          {quote.untilFreeShippingKurus > 0 ? (
            <p className="text-sm text-muted-foreground">
              {t.untilFree.replace(
                "{amount}",
                formatKurus(quote.untilFreeShippingKurus),
              )}
            </p>
          ) : null}

          {appliedCode ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span role="status">
                {t.couponApplied.replace("{code}", () => appliedCode)}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={removeCoupon}
              >
                {t.removeCoupon}
              </Button>
            </div>
          ) : (
            <form onSubmit={applyCoupon} noValidate className="grid gap-2">
              <Label htmlFor="coupon">{t.coupon}</Label>
              <div className="flex gap-2">
                <Input
                  id="coupon"
                  value={couponInput}
                  onChange={(event) => setCouponInput(event.target.value)}
                  autoComplete="off"
                  aria-invalid={couponError ? true : undefined}
                  aria-describedby={couponError ? "coupon-error" : undefined}
                />
                <Button type="submit" variant="outline" disabled={busy}>
                  {t.applyCoupon}
                </Button>
              </div>
              {couponError ? (
                <p id="coupon-error" className="text-sm text-destructive">
                  {couponError}
                </p>
              ) : null}
            </form>
          )}

          {signedIn ? (
            <>
              {checkoutEnabled ? (
                <ButtonLink href="/odeme" size="lg">
                  {t.checkout}
                </ButtonLink>
              ) : (
                <>
                  <Button size="lg" disabled>
                    {t.checkout}
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    {t.checkoutSoon}
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              <ButtonLink href={signInPath("/sepet")} size="lg">
                {t.signInToCheckout}
              </ButtonLink>
              <p className="text-sm text-muted-foreground">{t.guestNote}</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function CartRow({
  line,
  busy,
  onChange,
}: {
  line: QuotedLine;
  busy: boolean;
  onChange: (quantity: number) => void;
}) {
  const name = `${line.productName} (${line.variantName})`;
  const quantityId = `qty-${line.variantId}`;
  return (
    <li className="grid grid-cols-[5rem_1fr] gap-4 py-4 sm:grid-cols-[6rem_1fr_auto]">
      <ProductPicture imageKey={line.imageKey} sizes="96px" />
      <div className="grid content-start gap-1">
        <Link
          href={`/magaza/${line.productSlug}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {line.productName}
        </Link>
        <p className="text-sm text-muted-foreground">{line.variantName}</p>
        <p className="text-sm tabular-nums">
          {formatKurus(line.unitPriceKurus)}
        </p>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-3 sm:justify-end">
        <Label htmlFor={quantityId} className="sr-only">
          {tr.cart.quantity}
        </Label>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={tr.cart.decrease.replace("{name}", () => name)}
          disabled={busy || line.quantity <= 1}
          onClick={() => onChange(line.quantity - 1)}
        >
          −
        </Button>
        <Input
          id={quantityId}
          type="number"
          inputMode="numeric"
          min={1}
          max={line.maxQuantity}
          defaultValue={line.quantity}
          key={line.quantity}
          disabled={busy}
          className="w-16 text-center tabular-nums"
          onBlur={(event) => {
            const value = Math.trunc(Number(event.target.value));
            const next = Math.min(Math.max(value || 1, 1), line.maxQuantity);
            if (next !== line.quantity) onChange(next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={tr.cart.increase.replace("{name}", () => name)}
          disabled={busy || line.quantity >= line.maxQuantity}
          onClick={() => onChange(line.quantity + 1)}
        >
          +
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={tr.cart.removeLabel.replace("{name}", () => name)}
          disabled={busy}
          onClick={() => onChange(0)}
        >
          {tr.cart.remove}
        </Button>
        <p className="w-full text-sm font-medium tabular-nums sm:text-right">
          {formatKurus(line.unitPriceKurus * line.quantity)}
        </p>
      </div>
    </li>
  );
}
