import type { Metadata } from "next";
import { z } from "zod";
import Link from "next/link";
import { PayoutRequest } from "@/components/payouts/payout-request";
import { ReportControl } from "@/components/moderation/report-control";
import { ButtonLink } from "@/components/ui/button-link";
import {
  EARNING_PERIODS,
  earningRange,
  type EarningPeriodId,
} from "@/lib/earning-period";
import { formatDateTime } from "@/lib/format-date";
import { PAYOUT_MIN } from "@/lib/tips";
import tr from "@/messages/tr.json";
import { getEarningTotals, listEarnings } from "@/server/earnings";
import { requireUser } from "@/server/guards";
import { getPayoutBalance, listOwnPayouts } from "@/server/payouts";

const t = tr.earnings;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const searchSchema = z.object({
  imlec: z.uuid().optional().catch(undefined),
  donem: z.enum(EARNING_PERIODS).catch("tumu"),
});

const p = tr.payouts;
const pageHref = (period: EarningPeriodId, cursor?: string) => {
  const query = new URLSearchParams();
  if (period !== "tumu") query.set("donem", period);
  if (cursor) query.set("imlec", cursor);
  const text = query.toString();
  return text ? `/studyo/kazanc?${text}` : "/studyo/kazanc";
};

const tokens = (value: number) =>
  t.tokens.replace("{count}", value.toLocaleString("tr-TR"));

const chapterName = (number: number) =>
  tr.work.chapterNumber.replace("{number}", String(number));

/** Yazarın kazancı: yalnızca kendi kayıtları (authorId oturumdan gelir). */
export default async function EarningsPage({
  searchParams,
}: PageProps<"/studyo/kazanc">) {
  const user = await requireUser("/studyo/kazanc");
  const { imlec, donem } = searchSchema.parse(await searchParams);
  const range = earningRange(donem);
  const [totals, history, balance, payouts] = await Promise.all([
    getEarningTotals(user.id, range),
    listEarnings(user.id, imlec, range),
    getPayoutBalance(user.id),
    listOwnPayouts(user.id),
  ]);
  const cards = [
    { label: t.gross, value: totals.gross },
    { label: t.fee, value: totals.fee },
    { label: t.net, value: totals.net },
  ];
  const hasOpen = balance.open > 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-prose text-pretty text-muted-foreground">
        {t.lead}
      </p>
      <nav aria-label={t.periodLabel} className="mt-8">
        <ul className="flex flex-wrap gap-2">
          {EARNING_PERIODS.map((period) => (
            <li key={period}>
              <Link
                href={pageHref(period)}
                aria-current={period === donem ? "page" : undefined}
                className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:border-primary aria-[current=page]:font-semibold"
              >
                {t.periods[period]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <dl className="mt-6 grid gap-4 sm:grid-cols-3">
        {cards.map(({ label, value }) => (
          <div key={label} className="rounded-lg border border-border p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {tokens(value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-muted-foreground">
        {t.bySource
          .replace("{unlock}", tokens(totals.unlock))
          .replace("{tip}", tokens(totals.tip))}
      </p>

      <section aria-labelledby="odeme" className="mt-12">
        <h2 id="odeme" className="text-2xl font-semibold">
          {p.title}
        </h2>
        <p className="mt-2 max-w-prose text-pretty text-muted-foreground">
          {p.lead}
        </p>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            { label: p.available, value: balance.available },
            { label: p.open, value: balance.open },
            { label: p.paidTotal, value: balance.paid },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-lg border border-border p-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {tokens(value)}
              </dd>
            </div>
          ))}
        </dl>
        {hasOpen ? (
          <p className="mt-4 text-sm">{p.hasOpen}</p>
        ) : balance.available >= PAYOUT_MIN ? (
          <PayoutRequest available={balance.available} />
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            {p.belowMin.replace("{min}", String(PAYOUT_MIN))}
          </p>
        )}
        {payouts.length > 0 && (
          <ul className="mt-6 grid gap-2 text-sm">
            {payouts.map((payout) => (
              <li
                key={payout.id}
                className="grid gap-1 rounded-lg border border-border p-3"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-medium tabular-nums">
                    {tokens(payout.amount)}
                  </span>
                  <span>{p.status[payout.status]}</span>
                  <time
                    dateTime={payout.createdAt.toISOString()}
                    className="text-muted-foreground"
                  >
                    {formatDateTime(payout.createdAt)}
                  </time>
                </div>
                {payout.reference && (
                  <span className="wrap-break-word text-muted-foreground">
                    {p.referenceShown.replace("{ref}", payout.reference)}
                  </span>
                )}
                {payout.rejectReason && (
                  <span className="wrap-break-word text-muted-foreground">
                    {p.reasonShown.replace("{reason}", payout.rejectReason)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="hareketler" className="mt-12">
        <h2 id="hareketler" className="text-2xl font-semibold">
          {t.history}
        </h2>
        {history.items.length === 0 ? (
          <p className="mt-4 text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {history.items.map((item) => {
              const sender = item.tip?.sender;
              const what = item.unlock
                ? t.unlock
                    .replace("{work}", item.unlock.chapter.work.title)
                    .replace(
                      "{chapter}",
                      chapterName(item.unlock.chapter.number),
                    )
                : item.tip
                  ? t.tip.replace(
                      "{name}",
                      sender && !sender.purgedAt ? sender.name : t.deletedUser,
                    )
                  : t.unlockGone;
              return (
                <li
                  key={item.id}
                  className="grid gap-1 rounded-lg border border-border p-3 text-sm"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="min-w-0 font-medium wrap-break-word">
                      {what}
                    </span>
                    {item.tip?.work && (
                      <span className="text-muted-foreground">
                        {t.tipWork.replace("{work}", item.tip.work.title)}
                      </span>
                    )}
                    <time
                      dateTime={item.createdAt.toISOString()}
                      className="text-muted-foreground"
                    >
                      {formatDateTime(item.createdAt)}
                    </time>
                    <span className="ms-auto font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                      +{item.net.toLocaleString("tr-TR")}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {t.split
                      .replace("{gross}", String(item.gross))
                      .replace("{percent}", String(item.feePercent))
                      .replace("{fee}", String(item.fee))}
                  </span>
                  {item.tip?.message && (
                    // Düz metin: kullanıcı içeriği HTML olarak basılmaz.
                    <p className="mt-1 rounded-md bg-muted p-2 wrap-break-word whitespace-pre-line">
                      {item.tip.message}
                    </p>
                  )}
                  {sender && !sender.purgedAt && item.tip?.message && (
                    <ReportControl
                      target={{ type: "USER", id: sender.id }}
                      ownerId={sender.id}
                      path="/studyo/kazanc"
                      className="-ml-2.5 justify-self-start"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {history.next && (
          <ButtonLink
            href={pageHref(donem, history.next)}
            variant="outline"
            className="mt-6"
          >
            {t.older}
          </ButtonLink>
        )}
      </section>
    </div>
  );
}
