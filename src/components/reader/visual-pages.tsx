"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { PageStrip, type StripPage } from "@/components/reader/page-strip";
import { useReaderSettings } from "@/components/reader/use-reader-settings";

// İlk ekranı ve hemen altını dolduran sayfalar beklemeden yüklenir; gerisini
// tarayıcı okur yaklaştıkça indirir (loading="lazy").
const EAGER = 3;
// Sayfa uzun süre açık kalınca imzalı adreslerin süresi dolar; görsel
// yüklenemezse sayfa yeni adreslerle tazelenir, ama dakikada en çok bir kez.
const REFRESH_GAP = 60_000;

/** Görsel yüklenemezse sayfayı yeni imzalı adreslerle tazeler. */
export function useRefreshOnError(): () => void {
  const router = useRouter();
  const refreshedAt = useRef(0);
  return () => {
    const now = Date.now();
    if (now - refreshedAt.current < REFRESH_GAP) return;
    refreshedAt.current = now;
    router.refresh();
  };
}

/** Okuyucudaki görsel bölüm: veri tasarrufu ayarını izler. */
export function VisualPages({
  pages,
  initialSettings,
}: {
  pages: StripPage[];
  initialSettings: string;
}) {
  const { settings } = useReaderSettings(initialSettings);
  const saver = settings.saver === "on";
  const onError = useRefreshOnError();

  return (
    <PageStrip
      pages={pages}
      eagerCount={saver ? 1 : EAGER}
      saver={saver}
      onError={onError}
    />
  );
}
