import { cn } from "cn";
import { StarIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/explore/filter-form";
import { formatAverage } from "@/components/rating/rating-summary";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCard, WorkGrid } from "@/components/work/work-grid";
import { getCurrentUser } from "@/lib/session";
import { explorePath, exploreSchema, SORTS } from "@/lib/validators/explore";
import tr from "@/messages/tr.json";
import { COUNT_MAX, exploreWorks, findTag } from "@/server/explore";
import { listGenres } from "@/server/works";

const t = tr.explore;

export const metadata: Metadata = {
  title: t.title,
  // Filtreli adresler arama motorunda ayrı sayfa sayılmasın.
  alternates: { canonical: "/kesfet" },
};
export const instant = false;

export default async function ExplorePage({
  searchParams,
}: PageProps<"/kesfet">) {
  const query = exploreSchema.parse(await searchParams);
  const { imlec, ...filters } = query;
  const user = await getCurrentUser();
  const [{ items, count, isClose, next }, genres, tag] = await Promise.all([
    exploreWorks(user, query),
    listGenres(),
    query.etiket ? findTag(query.etiket) : null,
  ]);
  const { sirala, ...rest } = filters;
  const isFiltered = Object.values(rest).some((value) => value !== undefined);
  const tagName = tag?.name ?? query.etiket ?? "";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <div className="mt-8 max-w-4xl">
        {/* Adres değişince alanlar yeni seçimi göstersin. */}
        <FilterForm
          key={explorePath(filters)}
          query={query}
          genres={genres}
          canSeeAdult={Boolean(user?.adultConfirmedAt)}
        />
      </div>
      {query.etiket && (
        <p className="mt-5">
          <Badge
            variant="secondary"
            className="h-8 gap-1.5 px-3 text-sm"
            render={
              <Link
                href={explorePath({ ...filters, etiket: undefined })}
                aria-label={t.removeTag.replace("{tag}", () => tagName)}
              />
            }
          >
            {t.tag.replace("{tag}", () => tagName)}
            <XIcon aria-hidden />
          </Badge>
        </p>
      )}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 border-b border-border">
        <nav aria-label={t.sort} className="flex gap-5">
          {SORTS.map((sort) => (
            <Link
              key={sort}
              href={explorePath({ ...filters, sirala: sort })}
              aria-current={sort === sirala ? "page" : undefined}
              className={cn(
                "-mb-px rounded-t-sm border-b-2 border-transparent py-3 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                sort === sirala && "border-primary text-foreground",
              )}
            >
              {t.sorts[sort]}
            </Link>
          ))}
        </nav>
        <p role="status" className="py-3 text-sm text-muted-foreground">
          {t.count.replace(
            "{count}",
            count > COUNT_MAX
              ? `${COUNT_MAX.toLocaleString("tr-TR")}+`
              : count.toLocaleString("tr-TR"),
          )}
        </p>
      </div>
      {isClose && (
        <p className="mt-6">
          {t.close.replace("{query}", () => query.q ?? "")}
        </p>
      )}
      {items.length > 0 ? (
        <div className="mt-8">
          <WorkGrid>
            {items.map((item) => (
              <WorkCard
                key={item.id}
                href={`/eser/${item.slug}`}
                title={item.title}
                coverKey={item.coverKey}
                genre={item.genre}
                chapterCount={item.chapterCount}
              >
                {(item.ratingAverage !== null || item.stage !== "ONGOING") && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    {item.ratingAverage !== null && (
                      <span className="inline-flex items-center gap-1">
                        <StarIcon
                          aria-hidden
                          className="size-4 fill-current text-primary"
                        />
                        <span className="sr-only">
                          {t.rating.replace(
                            "{average}",
                            formatAverage(item.ratingAverage),
                          )}
                        </span>
                        <span aria-hidden>
                          {formatAverage(item.ratingAverage)}
                        </span>
                      </span>
                    )}
                    {item.stage !== "ONGOING" && tr.work.stage[item.stage]}
                  </p>
                )}
              </WorkCard>
            ))}
          </WorkGrid>
        </div>
      ) : (
        <div className="mt-12 max-w-prose">
          <p className="text-xl font-semibold">
            {isFiltered ? t.none : t.empty}
          </p>
          {isFiltered && (
            <p className="mt-2 text-muted-foreground">{t.noneLead}</p>
          )}
        </div>
      )}
      {(imlec || next) && (
        <div className="mt-10 flex flex-wrap gap-2">
          {imlec && (
            <ButtonLink href={explorePath(filters)} variant="outline">
              {t.first}
            </ButtonLink>
          )}
          {next && (
            <ButtonLink
              href={explorePath({ ...filters, imlec: next })}
              variant="outline"
            >
              {t.more}
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );
}
