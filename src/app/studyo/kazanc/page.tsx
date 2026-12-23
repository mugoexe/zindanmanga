import type { Metadata } from "next";
import { z } from "zod";
import { ReportControl } from "@/components/moderation/report-control";
import { ButtonLink } from "@/components/ui/button-link";
import { formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";
import { getEarningTotals, listEarnings } from "@/server/earnings";
import { requireUser } from "@/server/guards";

const t = tr.earnings;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const searchSchema = z.object({
  imlec: z.uuid().optional().catch(undefined),
});

const tokens = (value: number) =>
  t.tokens.replace("{count}", value.toLocaleString("tr-TR"));

const chapterName = (number: number) =>
  tr.work.chapterNumber.replace("{number}", String(number));

/** Yazarın kazancı: yalnızca kendi kayıtları (authorId oturumdan gelir). */
export default async function EarningsPage({
  searchParams,
}: PageProps<"/studyo/kazanc">) {
  const user = await requireUser("/studyo/kazanc");
  const { imlec } = searchSchema.parse(await searchParams);
  const [totals, history] = await Promise.all([
    getEarningTotals(user.id),
    listEarnings(user.id, imlec),
  ]);
  const cards = [
    { label: t.gross, value: totals.gross },
    { label: t.fee, value: totals.fee },
    { label: t.net, value: totals.net },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-prose text-pretty text-muted-foreground">
        {t.lead}
      </p>
      <dl className="mt-8 grid gap-4 sm:grid-cols-3">
        {cards.map(({ label, value }) => (
          <div key={label} className="rounded-lg border border-border p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {tokens(value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-muted-foreground">{t.payoutNote}</p>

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
            href={`/studyo/kazanc?imlec=${history.next}`}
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
