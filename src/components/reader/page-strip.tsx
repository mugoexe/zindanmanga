import { PageImage } from "@/components/reader/page-image";
import type { PageSegments } from "@/lib/page-segments";
import tr from "@/messages/tr.json";

export type StripPage = { id: string; segments: PageSegments };

/**
 * Görsel bölümün sayfaları alt alta, aralıksız (webtoon düzeni). Uzun sayfa
 * birkaç parçadan oluşur; ekran okuyucu her sayfayı bir kez duyar.
 */
export function PageStrip({
  pages,
  eagerCount = 1,
  saver = false,
  onError,
}: {
  pages: StripPage[];
  /** İlk ekranda görünen sayfalar beklemeden yüklenir. */
  eagerCount?: number;
  saver?: boolean;
  /** Bir görsel yüklenemedi (ör. adresin süresi doldu). */
  onError?: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[720px]">
      {pages.map((page, pageIndex) =>
        page.segments.map((segment, index) => (
          <PageImage
            key={`${page.id}-${index}`}
            segment={segment}
            alt={
              index === 0
                ? tr.reader.page.replace("{number}", String(pageIndex + 1))
                : ""
            }
            eager={pageIndex < eagerCount}
            priority={pageIndex === 0 && index === 0}
            saver={saver}
            onError={onError}
          />
        )),
      )}
    </div>
  );
}
