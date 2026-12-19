import { ModerationNav } from "@/components/moderation/moderation-nav";
import { SiteShell } from "@/components/layout/site-shell";
import tr from "@/messages/tr.json";

export default function ModerationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SiteShell>
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
        <h1 className="text-4xl font-bold tracking-tight">
          {tr.moderation.title}
        </h1>
        <ModerationNav />
        {children}
      </div>
    </SiteShell>
  );
}
