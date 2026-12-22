"use client";

import { cn } from "cn";
import { useId, useState } from "react";
import { formatKurus } from "@/lib/money";
import { stockState } from "@/lib/shop";
import tr from "@/messages/tr.json";

const t = tr.shop;

type Variant = { id: string; name: string; priceKurus: number; stock: number };

function StockLine({ stock }: { stock: number }) {
  const state = stockState(stock);
  return (
    <p
      className={cn(
        "font-medium",
        state.kind === "out" ? "text-muted-foreground" : "text-primary",
      )}
    >
      {state.kind === "low"
        ? t.stock.low.replace("{count}", String(state.count))
        : t.stock[state.kind]}
    </p>
  );
}

/**
 * Seçenek ve fiyat. Stoğu olan ilk seçenek seçili gelir. Sepet düğmesi
 * Blok C'de buraya eklenir; seçilen varyantın kimliği o zaman gönderilir.
 */
export function VariantPicker({ variants }: { variants: Variant[] }) {
  const legendId = useId();
  const [selectedId, setSelectedId] = useState(
    () => (variants.find(({ stock }) => stock > 0) ?? variants[0])?.id,
  );
  const selected = variants.find(({ id }) => id === selectedId) ?? variants[0];
  if (!selected) return null;

  return (
    <div className="grid gap-5">
      <p className="text-3xl font-bold tracking-tight">
        {formatKurus(selected.priceKurus)}
      </p>
      {variants.length > 1 && (
        <fieldset aria-labelledby={legendId} className="grid gap-2">
          <legend id={legendId} className="mb-2 font-medium">
            {t.variant}
          </legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((variant) => (
              <label
                key={variant.id}
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center rounded-lg border border-border px-4 text-sm font-medium has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  variant.stock <= 0 && "text-muted-foreground line-through",
                )}
              >
                <input
                  type="radio"
                  name="varyant"
                  value={variant.id}
                  checked={variant.id === selected.id}
                  onChange={() => setSelectedId(variant.id)}
                  className="sr-only"
                />
                {variant.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <StockLine stock={selected.stock} />
      <p className="text-sm text-muted-foreground">{t.buySoon}</p>
    </div>
  );
}
