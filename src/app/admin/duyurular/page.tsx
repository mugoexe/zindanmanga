import type { Metadata } from "next";
import { SettingsSection } from "@/components/account/settings-section";
import {
  AnnouncementForm,
  EndAnnouncementButton,
} from "@/components/admin/admin-forms";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { listAnnouncements } from "@/server/admin";
import { requireStaff } from "@/server/guards";

const t = tr.admin.announcements;

export const metadata: Metadata = { title: tr.admin.tabs.announcements };
export const instant = false;

export default async function AnnouncementsPage() {
  await requireStaff("/admin/duyurular");
  const items = await listAnnouncements();
  return (
    <>
      <SettingsSection title={t.new}>
        <AnnouncementForm />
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
                  <span className="text-sm text-muted-foreground">
                    {t.by
                      .replace("{name}", () => item.createdBy.name)
                      .replace("{date}", item.date)}
                  </span>
                </p>
                <p className="mt-2 wrap-anywhere">{item.text}</p>
                {item.href && (
                  <p className="mt-1 text-sm break-all text-muted-foreground">
                    {item.href}
                  </p>
                )}
                {item.isActive && (
                  <div className="mt-3">
                    <EndAnnouncementButton id={item.id} />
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
