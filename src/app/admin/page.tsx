import type { Metadata } from "next";
import Link from "next/link";
import { OpsStatus } from "@/components/admin/ops-status";
import tr from "@/messages/tr.json";
import { getDashboard } from "@/server/admin";
import { requireStaff } from "@/server/guards";
import { getOpsStatus } from "@/server/ops-status";

const t = tr.admin;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function AdminPage() {
  // Ek rol verilmedi: yalnızca yönetici.
  await requireStaff("/admin");
  const [stats, ops] = await Promise.all([getDashboard(), getOpsStatus()]);
  const cards = [
    { label: t.stats.users, value: stats.users },
    { label: t.stats.newUsers, value: stats.newUsers },
    { label: t.stats.activeUsers, value: stats.activeUsers },
    { label: t.stats.works, value: stats.works },
    {
      label: t.stats.openReports,
      value: stats.openReports,
      href: "/moderasyon",
    },
    {
      label: t.stats.openAppeals,
      value: stats.openAppeals,
      href: "/moderasyon/itirazlar",
    },
  ];
  const actions: Partial<Record<string, string>> = t.actions;
  return (
    <>
      <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {cards.map(({ label, value, href }) => (
          <div
            key={label}
            className="flex flex-col-reverse rounded-lg bg-card p-5 text-card-foreground"
          >
            <dt className="text-sm text-muted-foreground">
              {href ? (
                <Link href={href} className="underline underline-offset-4">
                  {label}
                </Link>
              ) : (
                label
              )}
            </dt>
            <dd className="text-3xl font-bold tracking-tight tabular-nums">
              {value.toLocaleString("tr-TR")}
            </dd>
          </div>
        ))}
      </dl>
      <OpsStatus rows={ops} />
      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">{t.recent}</h2>
        {stats.recent.length === 0 ? (
          <p className="mt-3 text-muted-foreground">{t.noRecent}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {stats.recent.map((item) => (
              <li key={item.id} className="flex flex-wrap gap-x-3 py-2">
                <span className="font-medium">
                  {actions[item.action] ?? item.action}
                </span>
                <span className="text-muted-foreground">
                  {item.actor.name}, {item.date}
                </span>
                {item.targetType === "USER" && item.targetId && (
                  <Link
                    href={`/admin/kullanicilar/${item.targetId}`}
                    className="text-primary underline underline-offset-4"
                  >
                    {t.users.open}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
