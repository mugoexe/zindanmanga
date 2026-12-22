"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { quoteCartAction } from "@/app/(public)/sepet/actions";
import { startCheckoutAction } from "@/app/(public)/odeme/actions";
import { FormError } from "@/components/forms/form-field";
import { formErrorMessage } from "@/components/forms/form-error";
import { readCoupon } from "@/components/shop/guest-cart";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { formatKurus } from "@/lib/money";
import tr from "@/messages/tr.json";
import type { AddressView } from "@/server/addresses";
import type { CartQuote } from "@/server/cart";

const t = tr.checkout;

/** Adres seçimi ve özet; ödeme iyzico'nun sayfasında yapılır. */
export function CheckoutView({
  addresses,
  enabled,
}: {
  addresses: AddressView[];
  enabled: boolean;
}) {
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [coupon, setCoupon] = useState<string | undefined>();
  const [addressId, setAddressId] = useState(
    addresses.find((address) => address.isDefault)?.id ?? addresses[0]?.id,
  );
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const termsBox = useRef<HTMLInputElement>(null);
  const [loading, startLoading] = useTransition();
  const [paying, startPaying] = useTransition();

  useEffect(() => {
    startLoading(async () => {
      const code = readCoupon();
      const result = await quoteCartAction({ coupon: code }).catch(() => null);
      if (!result || result.error || !result.quote) {
        setError(formErrorMessage(result?.error ?? { status: 500 }));
        return;
      }
      setCoupon(result.quote.coupon?.applied ? code : undefined);
      setQuote(result.quote);
    });
  }, []);

  function pay() {
    if (!quote || !addressId) return;
    if (!accepted) {
      setError(tr.auth.errors.termsRequired);
      termsBox.current?.focus();
      return;
    }
    setError(null);
    startPaying(async () => {
      const result = await startCheckoutAction({
        addressId,
        coupon,
        expectedTotalKurus: quote.amounts.totalKurus,
        acceptTerms: true,
      }).catch(() => ({ error: { status: 500 }, url: undefined }));
      if (result.error || !result.url) {
        setError(formErrorMessage(result.error ?? { status: 500 }));
        return;
      }
      window.location.assign(result.url);
    });
  }

  if (!quote) {
    return (
      <div className="mt-8">
        <p role="status" className="text-muted-foreground">
          {loading ? tr.cart.loading : null}
        </p>
        <FormError message={error} />
      </div>
    );
  }
  if (quote.lines.length === 0) {
    return (
      <div className="mt-8 grid justify-items-start gap-3">
        <p className="text-lg font-medium">{t.emptyCart}</p>
        <ButtonLink href="/magaza">{tr.cart.toShop}</ButtonLink>
      </div>
    );
  }

  const { amounts } = quote;
  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem]">
      <fieldset className="grid content-start gap-3">
        <legend className="mb-3 text-lg font-semibold">{t.address}</legend>
        {addresses.length === 0 ? (
          <div className="grid justify-items-start gap-3">
            <p className="text-muted-foreground">{t.noAddress}</p>
            <ButtonLink href="/hesap/adresler" variant="outline">
              {t.addAddress}
            </ButtonLink>
          </div>
        ) : (
          <>
            {addresses.map((address) => (
              <label
                key={address.id}
                className="flex cursor-pointer gap-3 rounded-lg border border-border p-4 has-checked:border-primary"
              >
                <input
                  type="radio"
                  name="address"
                  value={address.id}
                  checked={addressId === address.id}
                  onChange={() => setAddressId(address.id)}
                  className="mt-1 size-4 accent-primary"
                />
                <span className="grid gap-1 text-sm">
                  <span className="font-medium">{address.label}</span>
                  <span>
                    {address.fullName}, {address.line}, {address.district} /{" "}
                    {address.city}
                  </span>
                  <span className="text-muted-foreground">{address.phone}</span>
                </span>
              </label>
            ))}
            <ButtonLink
              href="/hesap/adresler"
              variant="ghost"
              size="sm"
              className="justify-self-start"
            >
              {t.manageAddresses}
            </ButtonLink>
          </>
        )}
      </fieldset>

      <section
        aria-labelledby="checkout-summary"
        className="grid content-start gap-4 rounded-lg border border-border p-5"
      >
        <h2 id="checkout-summary" className="text-lg font-semibold">
          {t.items}
        </h2>
        <ul className="grid gap-2 text-sm">
          {quote.lines.map((line) => (
            <li
              key={line.variantId}
              className="flex justify-between gap-3 tabular-nums"
            >
              <span>
                {line.productName} ({line.variantName}) × {line.quantity}
              </span>
              <span>{formatKurus(line.unitPriceKurus * line.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
          <dt>{tr.cart.subtotal}</dt>
          <dd className="text-right tabular-nums">
            {formatKurus(amounts.subtotalKurus)}
          </dd>
          {amounts.discountKurus > 0 && coupon ? (
            <>
              <dt>{tr.cart.discount.replace("{code}", () => coupon)}</dt>
              <dd className="text-right tabular-nums">
                −{formatKurus(amounts.discountKurus)}
              </dd>
            </>
          ) : null}
          <dt>{tr.cart.shipping}</dt>
          <dd className="text-right tabular-nums">
            {amounts.shippingKurus === 0
              ? tr.cart.freeShipping
              : formatKurus(amounts.shippingKurus)}
          </dd>
          <dt className="border-t border-border pt-2 text-base font-semibold">
            {tr.cart.total}
          </dt>
          <dd className="border-t border-border pt-2 text-right text-base font-semibold tabular-nums">
            {formatKurus(amounts.totalKurus)}
          </dd>
        </dl>
        {enabled ? (
          <Terms box={termsBox} checked={accepted} onChange={setAccepted} />
        ) : null}
        <FormError message={error} />
        {enabled ? (
          <>
            <Button size="lg" disabled={paying || !addressId} onClick={pay}>
              {paying ? t.paying : t.pay}
            </Button>
            <p className="text-sm text-muted-foreground">{t.consent}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t.disabled}</p>
        )}
        <ButtonLink href="/sepet" variant="ghost" size="sm">
          {t.backToCart}
        </ButtonLink>
      </section>
    </div>
  );
}

const legalLink =
  "rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function Terms({
  box,
  checked,
  onChange,
}: {
  box: React.RefObject<HTMLInputElement | null>;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const [before, middle, after] = t.terms.split(/\{pre\}|\{contract\}/);
  return (
    <div className="grid gap-2 text-sm">
      <label className="flex items-start gap-3">
        <input
          ref={box}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span>
          {before}
          <Link
            href="/yasal/on-bilgilendirme"
            target="_blank"
            className={legalLink}
          >
            {t.termsPre}
          </Link>
          {middle}
          <Link
            href="/yasal/mesafeli-satis"
            target="_blank"
            className={legalLink}
          >
            {t.termsContract}
          </Link>
          {after}
        </span>
      </label>
      <Link
        href="/yasal/iade-ve-cayma"
        target="_blank"
        className={`justify-self-start text-muted-foreground ${legalLink}`}
      >
        {t.termsReturns}
      </Link>
    </div>
  );
}
