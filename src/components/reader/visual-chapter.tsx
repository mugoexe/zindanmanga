"use client";

import { PagedPages } from "@/components/reader/paged-pages";
import type { StripPage } from "@/components/reader/page-strip";
import { useReaderSettings } from "@/components/reader/use-reader-settings";
import { VisualPages } from "@/components/reader/visual-pages";
import { isPaged } from "@/lib/reader-settings";

/**
 * Görsel bölüm: eserin türüne ya da okurun tercihine göre sayfa sayfa veya
 * dikey şerit. Sunucu da aynı çerezden çizer, açılışta okuyucu değişmez.
 */
export function VisualChapter({
  pages,
  initialSettings,
  workType,
}: {
  pages: StripPage[];
  initialSettings: string;
  workType: string;
}) {
  const { settings } = useReaderSettings(initialSettings);
  return isPaged(settings.mode, workType) ? (
    <PagedPages pages={pages} initialSettings={initialSettings} />
  ) : (
    <VisualPages pages={pages} initialSettings={initialSettings} />
  );
}
