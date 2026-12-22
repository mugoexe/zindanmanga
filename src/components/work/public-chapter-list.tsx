import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { LockIcon } from "lucide-react";
import { chapterLock, type ChapterLock } from "@/lib/chapter-lock";
import { formatDate, formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";

const t = tr.workPage;

interface PublicChapter {
  id: string;
  number: number;
  title: string;
  wordCount: number;
  publishedAt: Date | null;
  unlockAt: Date | null;
  unlockPrice: number | null;
}

/** Listede kilit rozeti: tarih, erken erişim fiyatı ya da kalıcı fiyat. */
function lockBadge({ until, price }: ChapterLock): string {
  const t = tr.reader;
  if (!until) return t.lockedBadgePaid.replace("{price}", String(price));
  const date = formatDateTime(until);
  return price
    ? t.lockedBadgePrice
        .replace("{price}", String(price))
        .replace("{date}", date)
    : t.lockedBadge.replace("{date}", date);
}

export function PublicChapterList({
  slug,
  chapters,
  next,
  newestFirst,
  isFirstPage,
}: {
  slug: string;
  chapters: PublicChapter[];
  next?: number;
  newestFirst: boolean;
  isFirstPage: boolean;
}) {
  const path = `/eser/${slug}`;
  const order = newestFirst ? "sira=yeni&" : "";

  return (
    <section aria-labelledby="bolumler" className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2
          id="bolumler"
          className="scroll-mt-24 text-2xl font-semibold tracking-tight"
        >
          {t.chapters}
        </h2>
        <Link
          href={newestFirst ? path : `${path}?sira=yeni`}
          scroll={false}
          className="rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {newestFirst ? t.oldestFirst : t.newestFirst}
        </Link>
      </div>
      <ul className="mt-5 divide-y divide-border border-y border-border">
        {chapters.map(
          ({
            id,
            number,
            title,
            wordCount,
            publishedAt,
            unlockAt,
            unlockPrice,
          }) => {
            const locked = chapterLock({ unlockAt, unlockPrice });
            return (
              <li key={id}>
                <Link
                  href={`/oku/${slug}/${id}`}
                  // Uzun listede her satır için önden yükleme yapılmasın.
                  prefetch={false}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-sm px-2 py-3.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1 basis-60 font-medium wrap-break-word">
                    {tr.work.chapterNumber.replace("{number}", String(number))}
                    {title && `: ${title}`}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {tr.work.wordCount.replace(
                      "{count}",
                      wordCount.toLocaleString("tr-TR"),
                    )}
                    {publishedAt && `, ${formatDate(publishedAt)}`}
                  </span>
                  {locked && (
                    <span className="flex basis-full items-center gap-1.5 text-sm text-muted-foreground">
                      <LockIcon aria-hidden className="size-3.5" />
                      {lockBadge(locked)}
                    </span>
                  )}
                </Link>
              </li>
            );
          },
        )}
      </ul>
      {(next || !isFirstPage) && (
        <div className="mt-6 flex flex-wrap gap-3">
          {!isFirstPage && (
            <ButtonLink
              href={newestFirst ? `${path}?sira=yeni` : path}
              variant="outline"
            >
              {t.firstPage}
            </ButtonLink>
          )}
          {next && (
            <ButtonLink
              href={`${path}?${order}sonra=${next}#bolumler`}
              variant="outline"
            >
              {t.nextPage}
            </ButtonLink>
          )}
        </div>
      )}
    </section>
  );
}
