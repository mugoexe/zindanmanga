import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { PayoutReview } from "@/components/payouts/payout-review";
import { ButtonLink } from "@/components/ui/button-link";
import { PayoutStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listAdminPayouts } from "@/server/payouts";

const t = tr.payouts.admin;
const p = tr.payouts;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const STATUSES = Object.values(PayoutStatus);
const searchSchema = z.object({
  durum: z.enum(STATUSES).optional().catch(undefined),
  imlec: z.uuid().optional().catch(undefined),
});

const link =
  "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:font-semibold aria-[current=page]:underline";

/** Yazar ödeme talepleri. Yalnızca yönetici; para elle gönderilir. */
export default async function AdminPayoutsPage({
  searchParams,
}: PageProps<"/admin/odemeler">) {
  await requireStaff("/admin/odemeler");
  const { durum, imlec } = searchSchema.parse(await searchParams);
  const status = durum ?? PayoutStatus.PENDING;
  const { items, next } = await listAdminPayouts(status, imlec);

  return (
    <SettingsSection title={t.title}>
      <p className="max-w-prose text-pretty text-muted-foreground">{t.lead}</p>
      <nav aria-label={t.filter} className="mt-4">
        <ul className="flex flex-wrap gap-4 text-sm">
          {STATUSES.map((value) => (
            <li key={value}>
              <Link
                href={`/admin/odemeler?durum=${value}`}
                aria-current={value === status ? "page" : undefined}
                className={link}
              >
                {p.status[value]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {items.length === 0 ? (
        <p className="mt-6 text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-6 grid gap-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid gap-3 rounded-lg border border-border p-4"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-lg font-semibold tabular-nums">
                  {tr.earnings.tokens.replace(
                    "{count}",
                    item.amount.toLocaleString("tr-TR"),
                  )}
                </span>
                <span className="min-w-0 wrap-break-word">
                  {item.author.name}
                  {item.author.username && ` (@${item.author.username})`}
                </span>
                <span className="min-w-0 wrap-break-word text-muted-foreground">
                  {item.author.email}
                </span>
                <time
                  dateTime={item.createdAt.toISOString()}
                  className="text-sm text-muted-foreground"
                >
                  {formatDateTime(item.createdAt)}
                </time>
              </div>
              {item.reviewedBy && (
                <p className="text-sm text-muted-foreground">
                  {t.reviewedBy.replace("{name}", item.reviewedBy.name)}
                </p>
              )}
              {item.reference && (
                <p className="text-sm wrap-break-word">
                  {p.referenceShown.replace("{ref}", item.reference)}
                </p>
              )}
              {item.rejectReason && (
                <p className="text-sm wrap-break-word">
                  {p.reasonShown.replace("{reason}", item.rejectReason)}
                </p>
              )}
              {(item.status === "PENDING" || item.status === "APPROVED") && (
                <PayoutReview id={item.id} status={item.status} />
              )}
            </li>
          ))}
        </ul>
      )}
      {next && (
        <ButtonLink
          href={`/admin/odemeler?durum=${status}&imlec=${next}`}
          variant="outline"
          className="mt-6"
        >
          {t.older}
        </ButtonLink>
      )}
    </SettingsSection>
  );
}
