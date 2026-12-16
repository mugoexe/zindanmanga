import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { LibraryEntry } from "@/components/library/library-entry";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { listContinue, listLibrary } from "@/server/library";

const t = tr.library;

export const metadata: Metadata = { title: t.title };
// Liste kişiye özeldir, önbelleğe girmez.
export const instant = false;

const searchSchema = z.object({
  liste: z.enum(["kayitli"]).optional().catch(undefined),
  imlec: z.uuid().optional().catch(undefined),
});

export default async function LibraryPage({
  searchParams,
}: PageProps<"/kutuphane">) {
  const user = await requireUser("/kutuphane");
  const { liste, imlec } = searchSchema.parse(await searchParams);
  const isSaved = liste === "kayitli";
  const { items, nextCursor } = isSaved
    ? await listLibrary(user, imlec)
    : await listContinue(user, imlec);

  const views = [
    { href: "/kutuphane", label: t.continue, isCurrent: !isSaved },
    { href: "/kutuphane?liste=kayitli", label: t.saved, isCurrent: isSaved },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <nav
        aria-label={t.views}
        className="mt-8 flex gap-6 border-b border-border"
      >
        {views.map(({ href, label, isCurrent }) => (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className={cn(
              "-mb-px rounded-t-sm border-b-2 border-transparent py-3 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
              isCurrent && "border-primary text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <div className="mt-12 max-w-prose">
          <p className="text-xl font-semibold">
            {isSaved ? t.emptySaved : t.emptyContinue}
          </p>
          <p className="mt-2 text-pretty text-muted-foreground">
            {isSaved ? t.emptySavedLead : t.emptyContinueLead}
          </p>
          <ButtonLink href="/kesfet" variant="outline" className="mt-6">
            {t.explore}
          </ButtonLink>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((entry) => (
            <LibraryEntry key={entry.id} entry={entry} isRemovable={isSaved} />
          ))}
        </ul>
      )}
      {nextCursor && (
        <ButtonLink
          href={`/kutuphane?${isSaved ? "liste=kayitli&" : ""}imlec=${nextCursor}`}
          variant="outline"
          className="mt-8"
        >
          {t.more}
        </ButtonLink>
      )}
    </div>
  );
}
