"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { buyTokensAction } from "@/app/hesap/cuzdan/actions";
import { formErrorMessage } from "@/components/forms/form-error";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { formatKurus } from "@/lib/money";
import type { TokenPack } from "@/lib/tokens";
import tr from "@/messages/tr.json";

const t = tr.wallet;

/** Paket seçimi; ödeme iyzico'nun sayfasında yapılır. */
export function TokenShop({ packs }: { packs: readonly TokenPack[] }) {
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);

  function buy(packId: string) {
    if (!accepted) {
      setError(tr.auth.errors.waiverRequired);
      box.current?.focus();
      return;
    }
    setError(null);
    setChosen(packId);
    startTransition(async () => {
      const result = await buyTokensAction({
        packId,
        acceptWaiver: true,
      }).catch(() => ({ error: { status: 500 }, url: undefined }));
      if (result.error || !result.url) {
        setError(formErrorMessage(result.error ?? { status: 500 }));
        return;
      }
      window.location.assign(result.url);
    });
  }

  return (
    <div className="grid gap-4">
      <ul className="grid gap-3 sm:grid-cols-3">
        {packs.map((pack) => (
          <li
            key={pack.id}
            className="grid gap-3 rounded-lg border border-border p-4"
          >
            <p className="text-lg font-semibold">
              {t.pack.replace("{tokens}", String(pack.tokens))}
            </p>
            <p className="text-muted-foreground tabular-nums">
              {formatKurus(pack.priceKurus)}
            </p>
            <Button
              disabled={pending}
              onClick={() => buy(pack.id)}
              aria-label={`${t.pack.replace("{tokens}", String(pack.tokens))}: ${t.buy}`}
            >
              {pending && chosen === pack.id ? t.paying : t.buy}
            </Button>
          </li>
        ))}
      </ul>
      <label className="flex items-start gap-3 text-sm">
        <input
          ref={box}
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span>{t.waiver}</span>
      </label>
      <Link
        href="/yasal/iade-ve-cayma"
        target="_blank"
        className="justify-self-start rounded-sm text-sm text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t.waiverMore}
      </Link>
      <FormError message={error} />
    </div>
  );
}
