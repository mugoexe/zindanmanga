import Link from "next/link";
import { RemoveFromLibrary } from "@/components/library/library-button";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCover } from "@/components/work/work-cover";
import tr from "@/messages/tr.json";
import type { LibraryEntry as Entry } from "@/server/library";

const t = tr.library;

function Place({ progress }: { progress: PublicEntry["progress"] }) {
  if (!progress) {
    return <p className="text-sm text-muted-foreground">{t.notStarted}</p>;
  }
  const { number, percent, upcoming } = progress;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t.place
          .replace("{number}", String(number))
          .replace("{percent}", String(percent))}
      </p>
      <p className="mt-2">
        {upcoming > 0 ? (
          <Badge>{t.upcoming.replace("{count}", String(upcoming))}</Badge>
        ) : (
          <Badge variant="secondary">{t.lastChapter}</Badge>
        )}
      </p>
    </>
  );
}

type PublicEntry = Extract<Entry, { isAvailable: true }>;

export function LibraryEntry({
  entry,
  isRemovable,
}: {
  entry: Entry;
  isRemovable: boolean;
}) {
  const { id, title } = entry;
  if (!entry.isAvailable) {
    return (
      <li className="flex items-center gap-4 py-5">
        <div className="min-w-0 flex-1">
          <p className="font-semibold wrap-break-word">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.unavailable}</p>
        </div>
        {isRemovable && <RemoveFromLibrary workId={id} title={title} />}
      </li>
    );
  }

  const { slug, coverKey, author, progress } = entry;
  return (
    <li className="flex gap-4 py-5 sm:gap-6">
      {/* Ad zaten bağlantı, kapak klavyede ikinci kez durak olmasın. */}
      <Link href={`/eser/${slug}`} tabIndex={-1} aria-hidden>
        <WorkCover
          title={title}
          coverKey={coverKey}
          sizes="96px"
          className="w-20 sm:w-24"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-snug font-semibold wrap-break-word">
          <Link
            href={`/eser/${slug}`}
            className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {title}
          </Link>
        </h2>
        <p className="mb-2 text-sm text-muted-foreground">{author}</p>
        <Place progress={progress} />
        {progress?.chapterId && (
          <ButtonLink
            href={`/oku/${slug}/${progress.chapterId}`}
            aria-label={t.readWork.replace("{title}", () => title)}
            className="mt-4"
          >
            {t.read}
          </ButtonLink>
        )}
      </div>
      {isRemovable && <RemoveFromLibrary workId={id} title={title} />}
    </li>
  );
}
