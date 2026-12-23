import type { Metadata } from "next";
import { SettingsSection } from "@/components/account/settings-section";
import { PremiumPlans } from "@/components/premium/premium-plans";
import { formatDateTime } from "@/lib/format-date";
import { isPremium } from "@/lib/premium";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listOwnPremium } from "@/server/premium";
import { getBalance } from "@/server/wallet";

const t = tr.premium;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function PremiumPage() {
  const user = await requireUser("/hesap/premium");
  const [balance, history] = await Promise.all([
    getBalance(user.id),
    listOwnPremium(user.id),
  ]);
  const active = isPremium(user);

  return (
    <div className="grid gap-10">
      <SettingsSection title={t.title}>
        <p className="text-pretty text-muted-foreground">{t.lead}</p>
        <ul className="mt-4 grid list-disc gap-1 ps-5 text-sm">
          {t.perks.map((perk) => (
            <li key={perk}>{perk}</li>
          ))}
        </ul>
        <p className="mt-6 font-medium" role="status">
          {active && user.premiumUntil
            ? t.activeUntil.replace("{date}", () =>
                formatDateTime(user.premiumUntil!),
              )
            : t.inactive}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {tr.reader.balance.replace("{count}", String(balance))}
        </p>
        <PremiumPlans balance={balance} active={active} />
        <p className="mt-4 text-sm text-muted-foreground">{t.noAutoRenew}</p>
      </SettingsSection>
      {history.length > 0 && (
        <SettingsSection title={t.history}>
          <ul className="grid gap-2 text-sm">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-border p-3"
              >
                <span className="font-medium">{t.plans[item.plan]}</span>
                <span className="text-muted-foreground">
                  {t.period
                    .replace("{start}", () => formatDateTime(item.startsAt))
                    .replace("{end}", () => formatDateTime(item.endsAt))}
                </span>
                <span className="ms-auto tabular-nums">
                  {t.price.replace("{price}", String(item.price))}
                </span>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
    </div>
  );
}
