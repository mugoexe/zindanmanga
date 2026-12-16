import type { Metadata } from "next";
import { SiteShell } from "@/components/layout/site-shell";
import tr from "@/messages/tr.json";
import { requireRole } from "@/server/guards";

export const metadata: Metadata = { robots: { index: false } };
export const instant = false;

export default async function AdminPage() {
  // Ek rol verilmedi: yalnızca admin.
  await requireRole("/admin");

  return (
    <SiteShell>
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <h1 className="text-4xl font-bold tracking-tight">{tr.admin.title}</h1>
        <p className="mt-3 text-muted-foreground">{tr.admin.lead}</p>
      </div>
    </SiteShell>
  );
}
