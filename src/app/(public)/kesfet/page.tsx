import { cn } from "cn";
import { XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/explore/filter-form";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { ListedWork } from "@/components/work/listed-work";
import { WorkGrid } from "@/components/work/work-grid";
import { clientIp } from "@/lib/security/client-ip";
import { consumeRateLimitOnce } from "@/lib/security/rate-limit";
import { getCurrentUser } from "@/lib/session";
import { WorkType } from "@/generated/prisma/enums";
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

/** Metin araması pahalıdır. Mobil ağlarda IP paylaşıldığı için geniş tutulur. */
const SEARCH_LIMIT = { window: 60, max: 60 };
const NOTHING = { items: [], count: 0, isClose: false, next: null };

export default async function ExplorePage({
  searchParams,
}: PageProps<"/kesfet">) {
  const query = exploreSchema.parse(await searchParams);
  const { imlec, ...filters } = query;
  const user = await getCurrentUser();
  const isLimited =
    query.q !== undefined &&
    !(
      await consumeRateLimitOnce(
        `search:${user?.id ?? (await clientIp())}`,
        explorePath(query),
        SEARCH_LIMIT,
      )
    ).allowed;
  const [{ items, count, isClose, next }, genres, tag] = await Promise.all([
    isLimited ? NOTHING : exploreWorks(user, query),
    listGenres(),
    query.etiket ? findTag(query.etiket) : null,
  ]);
  const { sirala, bicim, ...rest } = filters;
  const isFiltered =
    bicim !== undefined ||
    Object.values(rest).some((value) => value !== undefined);
  const tagName = tag?.name ?? query.etiket ?? "";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <nav aria-label={t.type} className="mt-6 flex flex-wrap gap-2">
        {[undefined, ...Object.values(WorkType)].map((type) => (
          <Link
            key={type ?? "hepsi"}
            href={explorePath({ ...filters, bicim: type })}
            aria-current={type === bicim ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
              type === bicim &&
                "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {type ? tr.work.type[type] : t.any}
          </Link>
        ))}
      </nav>
      <div className="mt-6 max-w-4xl">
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
      {isLimited ? (
        <p role="alert" className="mt-12 text-xl font-semibold">
          {t.limited}
        </p>
      ) : items.length > 0 ? (
        <div className="mt-8">
          <WorkGrid>
            {items.map((item) => (
              <ListedWork key={item.id} work={item} />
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
