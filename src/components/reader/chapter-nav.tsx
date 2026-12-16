import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

const t = tr.reader;

interface Neighbour {
  id: string;
}

export function ChapterNav({
  slug,
  previous,
  next,
}: {
  slug: string;
  previous: Neighbour | null;
  next: Neighbour | null;
}) {
  return (
    <nav aria-label={t.nav} className="mt-14 border-t border-border pt-8">
      {!next && <p className="mb-6 text-muted-foreground">{t.end}</p>}
      <div className="flex flex-wrap gap-3">
        {next && (
          <ButtonLink href={`/oku/${slug}/${next.id}`} size="lg">
            {t.next}
          </ButtonLink>
        )}
        {previous && (
          <ButtonLink
            href={`/oku/${slug}/${previous.id}`}
            size="lg"
            variant="outline"
          >
            {t.previous}
          </ButtonLink>
        )}
        <ButtonLink href={`/eser/${slug}#bolumler`} size="lg" variant="ghost">
          {t.allChapters}
        </ButtonLink>
      </div>
    </nav>
  );
}
