"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { buyPremiumAction } from "@/app/hesap/premium/actions";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { PREMIUM_PLANS, type PremiumPlanId } from "@/lib/premium";
import tr from "@/messages/tr.json";

const t = tr.premium;
const PLAN_IDS: PremiumPlanId[] = ["MONTHLY", "YEARLY"];

/** Plan kartları. Süre mevcut bitişin üstüne eklenir; otomatik yenileme yok. */
export function PremiumPlans({
  balance,
  active,
}: {
  balance: number;
  active: boolean;
}) {
  const router = useRouter();
  const { disabled, run } = useAction();
  // Aynı tıklamanın tekrarı aynı kimliği taşır; başarıdan sonra yenilenir.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2">
      {PLAN_IDS.map((id) => {
        const plan = PREMIUM_PLANS[id];
        const enough = balance >= plan.price;
        return (
          <li
            key={id}
            className="grid content-start gap-3 rounded-lg border border-border p-5"
          >
            <h3 className="text-lg font-semibold">{t.plans[id]}</h3>
            <p className="text-2xl font-bold tabular-nums">
              {t.price.replace("{price}", plan.price.toLocaleString("tr-TR"))}
            </p>
            <p className="text-sm text-muted-foreground">
              {t.days.replace("{days}", String(plan.days))}
            </p>
            {enough ? (
              <Button
                disabled={disabled}
                className="justify-self-start"
                onClick={() =>
                  run(
                    () =>
                      buyPremiumAction({
                        plan: id,
                        price: plan.price,
                        requestId,
                      }),
                    () => {
                      toast.success(t.bought);
                      setRequestId(crypto.randomUUID());
                      router.refresh();
                    },
                  )
                }
              >
                {active ? t.extend : t.buy}
              </Button>
            ) : (
              <div className="grid justify-items-start gap-2">
                <p className="text-sm text-muted-foreground">
                  {tr.reader.notEnough}
                </p>
                <ButtonLink href="/hesap/cuzdan" variant="outline">
                  {tr.reader.buyTokens}
                </ButtonLink>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
