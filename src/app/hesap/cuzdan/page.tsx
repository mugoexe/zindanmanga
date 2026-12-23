import type { Metadata } from "next";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { ButtonLink } from "@/components/ui/button-link";
import { TokenShop } from "@/components/wallet/token-shop";
import { formatDateTime } from "@/lib/format-date";
import { formatKurus } from "@/lib/money";
import { TOKEN_PACKS } from "@/lib/tokens";
import tr from "@/messages/tr.json";
import { listAddresses } from "@/server/addresses";
import { requireUser } from "@/server/guards";
import { paymentsEnabled } from "@/server/payments";
import { getOwnPurchase } from "@/server/token-purchases";
import { getBalance, listWalletTx } from "@/server/wallet";

const t = tr.wallet;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const searchSchema = z.object({
  imlec: z.uuid().optional().catch(undefined),
  yukleme: z.uuid().optional().catch(undefined),
});

const count = (value: number) =>
  t.tokens.replace("{count}", value.toLocaleString("tr-TR"));

export default async function WalletPage({
  searchParams,
}: PageProps<"/hesap/cuzdan">) {
  const user = await requireUser("/hesap/cuzdan");
  const { imlec, yukleme } = searchSchema.parse(await searchParams);
  const [balance, history, addresses, purchase] = await Promise.all([
    getBalance(user.id),
    listWalletTx(user.id, imlec),
    listAddresses(user.id),
    yukleme ? getOwnPurchase(user.id, yukleme) : null,
  ]);

  return (
    <>
      <SettingsSection title={t.title} lead={t.lead}>
        {purchase ? (
          <p
            role="status"
            className="mb-4 rounded-lg border border-border bg-muted p-4 text-sm"
          >
            {t.result[purchase.status].replace(
              "{tokens}",
              String(purchase.tokens),
            )}
          </p>
        ) : null}
        <dl>
          <dt className="text-sm text-muted-foreground">{t.balance}</dt>
          <dd className="text-3xl font-semibold tabular-nums">
            {count(balance)}
          </dd>
        </dl>
      </SettingsSection>
      <SettingsSection title={t.buyTitle} lead={t.buyLead}>
        {!paymentsEnabled() ? (
          <p className="text-sm text-muted-foreground">{t.disabled}</p>
        ) : addresses.length === 0 ? (
          <div className="grid justify-items-start gap-3">
            <p className="text-sm text-muted-foreground">{t.noAddress}</p>
            <ButtonLink href="/hesap/adresler" variant="outline">
              {t.addAddress}
            </ButtonLink>
          </div>
        ) : (
          <TokenShop packs={TOKEN_PACKS} />
        )}
      </SettingsSection>
      <SettingsSection title={t.history}>
        {history.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="grid gap-2">
            {history.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border border-border p-3 text-sm"
              >
                <span className="font-medium">{t.kinds[item.kind]}</span>
                <time
                  dateTime={item.createdAt.toISOString()}
                  className="text-muted-foreground"
                >
                  {formatDateTime(item.createdAt)}
                </time>
                {item.purchase ? (
                  <span className="text-muted-foreground">
                    {t.paidWith.replace(
                      "{price}",
                      formatKurus(item.purchase.priceKurus),
                    )}
                  </span>
                ) : item.tip ? (
                  <span className="min-w-0 wrap-break-word text-muted-foreground">
                    {t.tipTo.replace("{name}", item.tip.author.name)}
                  </span>
                ) : item.unlock ? (
                  <span className="min-w-0 wrap-break-word text-muted-foreground">
                    {t.spentOn
                      .replace("{work}", item.unlock.chapter.work.title)
                      .replace(
                        "{chapter}",
                        tr.work.chapterNumber.replace(
                          "{number}",
                          String(item.unlock.chapter.number),
                        ),
                      )}
                  </span>
                ) : null}
                <span
                  className={`ms-auto font-semibold tabular-nums ${item.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}
                >
                  {item.amount > 0 ? "+" : "−"}
                  {Math.abs(item.amount).toLocaleString("tr-TR")}
                </span>
                <span className="w-full text-xs text-muted-foreground sm:w-auto">
                  {t.after.replace(
                    "{count}",
                    item.balanceAfter.toLocaleString("tr-TR"),
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {history.next ? (
          <ButtonLink
            href={`/hesap/cuzdan?imlec=${history.next}`}
            variant="outline"
            className="mt-6"
          >
            {t.older}
          </ButtonLink>
        ) : null}
      </SettingsSection>
    </>
  );
}
