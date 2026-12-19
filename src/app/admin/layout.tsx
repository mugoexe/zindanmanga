import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { SiteShell } from "@/components/layout/site-shell";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { robots: { index: false } };

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SiteShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
        <h1 className="text-4xl font-bold tracking-tight">{tr.admin.title}</h1>
        <AdminNav />
        {children}
      </div>
    </SiteShell>
  );
}
