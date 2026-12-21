import { StarIcon } from "lucide-react";
import { formatAverage } from "@/components/rating/rating-summary";
import { WorkCard } from "@/components/work/work-grid";
import tr from "@/messages/tr.json";
import type { ListedWorkView } from "@/server/explore";

/** Keşfet ve ana sayfadaki eser kartı: puan ve durum da görünür. */
export function ListedWork({ work }: { work: ListedWorkView }) {
  const { ratingAverage, stage, type } = work;
  return (
    <WorkCard
      href={`/eser/${work.slug}`}
      title={work.title}
      coverKey={work.coverKey}
      // Okur çoğunlukla novel bekler: yalnızca görsel biçim işaretlenir.
      badge={type === "NOVEL" ? undefined : tr.work.type[type]}
      genre={work.genre}
      chapterCount={work.chapterCount}
    >
      {(ratingAverage !== null || stage !== "ONGOING") && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          {ratingAverage !== null && (
            <span className="inline-flex items-center gap-1">
              <StarIcon
                aria-hidden
                className="size-4 fill-current text-primary"
              />
              <span className="sr-only">
                {tr.explore.rating.replace(
                  "{average}",
                  formatAverage(ratingAverage),
                )}
              </span>
              <span aria-hidden>{formatAverage(ratingAverage)}</span>
            </span>
          )}
          {stage !== "ONGOING" && tr.work.stage[stage]}
        </p>
      )}
    </WorkCard>
  );
}
