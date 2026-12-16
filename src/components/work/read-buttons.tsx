import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

const t = tr.workPage;

export interface ChapterRef {
  id: string;
  number: number;
}

export interface ReadButtonsProps {
  slug: string;
  first: ChapterRef;
  latest: ChapterRef;
}

/** `current` varsa okur kaldığı bölüme döner, yoksa baştan başlar. */
export function ReadButtons({
  slug,
  first,
  latest,
  current,
}: ReadButtonsProps & { current?: ChapterRef | null }) {
  const main = current ?? first;
  return (
    <div className="mt-6 flex flex-wrap gap-3">
      <ButtonLink href={`/oku/${slug}/${main.id}`} size="lg">
        {current
          ? t.continue.replace("{number}", String(current.number))
          : t.start}
      </ButtonLink>
      {main.id !== first.id && (
        <ButtonLink
          href={`/oku/${slug}/${first.id}`}
          size="lg"
          variant="outline"
        >
          {t.startOver}
        </ButtonLink>
      )}
      {latest.id !== main.id && latest.id !== first.id && (
        <ButtonLink
          href={`/oku/${slug}/${latest.id}`}
          size="lg"
          variant="outline"
        >
          {t.latest}
        </ButtonLink>
      )}
    </div>
  );
}
