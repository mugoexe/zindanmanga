"use client";

import { PageStrip, type StripPage } from "@/components/reader/page-strip";
import { useReaderSettings } from "@/components/reader/use-reader-settings";

// İlk ekranı ve hemen altını dolduran sayfalar beklemeden yüklenir; gerisini
// tarayıcı okur yaklaştıkça indirir (loading="lazy").
const EAGER = 3;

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
  return (
    <PageStrip pages={pages} eagerCount={saver ? 1 : EAGER} saver={saver} />
  );
}
