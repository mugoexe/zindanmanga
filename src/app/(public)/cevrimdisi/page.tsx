import type { Metadata } from "next";
import { OfflineList } from "@/components/offline/offline-list";
import tr from "@/messages/tr.json";

const t = tr.offline;

export const metadata: Metadata = {
  title: t.title,
  robots: { index: false },
};

/**
 * Kayıtlı bölümler. Service worker bu sayfayı kurulumda saklar; bağlantı
 * yokken açılan her sayfa yerine bu gösterilir.
 */
export default function OfflinePage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 text-pretty text-muted-foreground">{t.lead}</p>
      <OfflineList />
    </main>
  );
}
