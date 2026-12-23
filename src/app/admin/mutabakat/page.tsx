import type { Metadata } from "next";
import { SettingsSection } from "@/components/account/settings-section";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { getReconciliation } from "@/server/payouts";

const t = tr.reconciliation;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const tokens = (value: number) =>
  tr.earnings.tokens.replace("{count}", value.toLocaleString("tr-TR"));

/** Jeton defteri mutabakatı. Yalnızca yönetici. */
export default async function ReconciliationPage() {
  await requireStaff("/admin/mutabakat");
  const report = await getReconciliation();
  const rows: [string, number][] = [
    [t.purchased, report.purchased],
    [t.refunded, report.refunded],
    [t.adjusted, report.adjusted],
    [t.spent, report.spent],
    [t.balances, report.balances],
    [t.earningsGross, report.earningsGross],
    [t.premium, report.premium],
    [t.platformRevenue, report.platformRevenue],
    [t.authorShare, report.authorShare],
    [t.paid, report.paid],
    [t.open, report.open],
    [t.owed, report.owed],
  ];
  const checks = [
    {
      ok: report.checks.walletsMatch,
      text: report.checks.walletsMatch
        ? t.walletsOk
        : t.walletsBad.replace("{count}", String(report.mismatchedWallets)),
    },
    {
      ok: report.checks.spendMatches,
      text: report.checks.spendMatches ? t.spendOk : t.spendBad,
    },
  ];

  return (
    <SettingsSection title={t.title}>
      <p className="max-w-prose text-pretty text-muted-foreground">{t.lead}</p>
      <ul className="mt-6 grid gap-2" aria-label={t.checks}>
        {checks.map(({ ok, text }) => (
          <li
            key={text}
            className={
              ok
                ? "rounded-lg border border-emerald-600/40 p-3 text-sm"
                : "rounded-lg border border-destructive p-3 text-sm font-semibold text-destructive"
            }
          >
            {ok ? t.ok : t.bad}: {text}
          </li>
        ))}
      </ul>
      <dl className="mt-6 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{tokens(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-muted-foreground">{t.note}</p>
    </SettingsSection>
  );
}
