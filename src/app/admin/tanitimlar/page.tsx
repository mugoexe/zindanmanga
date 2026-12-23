import type { Metadata } from "next";
import { SettingsSection } from "@/components/account/settings-section";
import { EndPromoButton, PromoForm } from "@/components/promos/promo-forms";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listPromos } from "@/server/promos";

const t = tr.promos.admin;

export const metadata: Metadata = { title: tr.admin.tabs.promos };
export const instant = false;

/** Ev içi tanıtım kartları. Yalnızca yönetici. */
export default async function PromosPage() {
  await requireStaff("/admin/tanitimlar");
  const items = await listPromos();
  return (
    <>
      <SettingsSection title={t.new}>
        <p className="max-w-prose text-pretty text-muted-foreground">
          {t.lead}
        </p>
        <div className="mt-4">
          <PromoForm />
        </div>
      </SettingsSection>
      <SettingsSection title={t.list}>
        {items.length === 0 ? (
          <p className="text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="grid gap-4">
            {items.map((item) => (
              <li key={item.id} className="rounded-lg border border-border p-4">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant={item.isActive ? "default" : "secondary"}>
                    {item.isActive ? t.active : t.ended}
                  </Badge>
                  <span className="text-sm">
                    {t.placements[item.placement]}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t.by
                      .replace("{name}", () => item.createdBy.name)
                      .replace("{date}", item.date)}
                  </span>
                </p>
                <p className="mt-2 font-semibold wrap-anywhere">{item.title}</p>
                <p className="mt-1 wrap-anywhere">{item.body}</p>
                <p className="mt-1 text-sm break-all text-muted-foreground">
                  {item.href}
                </p>
                {item.isActive && (
                  <div className="mt-3">
                    <EndPromoButton id={item.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
    </>
  );
}
