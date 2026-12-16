import { SettingsNav } from "@/components/account/settings-nav";
import { SiteShell } from "@/components/layout/site-shell";
import tr from "@/messages/tr.json";

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SiteShell>
      <div className="mx-auto w-full max-w-2xl px-4 py-12">
        <h1 className="text-4xl font-bold tracking-tight">
          {tr.account.title}
        </h1>
        <SettingsNav />
        {children}
      </div>
    </SiteShell>
  );
}
