import Link from "next/link";
import { WorkCover } from "@/components/work/work-cover";
import tr from "@/messages/tr.json";

export function WorkGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
      {children}
    </ul>
  );
}

/**
 * Yatay kayan raf. Klavyede bağlantılar arasında gezince kendisi kayar.
 * `relative`: kartlardaki gizli metinler (sr-only) sayfayı yana taşırmasın.
 */
export function WorkShelf({ children }: { children: React.ReactNode }) {
  return (
    <ul className="relative -mx-4 grid snap-x scroll-px-4 auto-cols-[9rem] grid-flow-col gap-x-5 overflow-x-auto px-4 pt-1 pb-4 sm:-mx-6 sm:scroll-px-6 sm:auto-cols-[11rem] sm:px-6">
      {children}
    </ul>
  );
}

export function WorkTile({
  href,
  title,
  coverKey,
  label,
  badge,
  children,
}: {
  href: string;
  title: string;
  coverKey: string | null;
  /** Bağlantı eser sayfasından başka yere gidiyorsa adı. */
  label?: string;
  /** Kapağın köşesindeki kısa etiket, örneğin görsel eserin biçimi. */
  badge?: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="min-w-0 snap-start">
      <Link
        href={href}
        aria-label={label}
        className="group block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="relative block">
          <WorkCover
            title={title}
            coverKey={coverKey}
            sizes="(min-width: 640px) 200px, 50vw"
          />
          {badge && (
            <span
              aria-hidden
              className="absolute bottom-2 left-2 rounded-sm bg-foreground/85 px-1.5 py-0.5 text-xs font-semibold text-background"
            >
              {badge}
            </span>
          )}
        </span>
        <span className="mt-3 line-clamp-2 font-semibold wrap-break-word underline-offset-4 group-hover:underline">
          {title}
        </span>
      </Link>
      {children}
    </li>
  );
}

export function WorkCard({
  genre,
  chapterCount,
  children,
  ...tile
}: {
  href: string;
  title: string;
  coverKey: string | null;
  badge?: string;
  genre: string;
  chapterCount: number;
  children?: React.ReactNode;
}) {
  return (
    <WorkTile {...tile}>
      <p className="mt-1 text-sm text-muted-foreground">
        {tile.badge && `${tile.badge}, `}
        {genre}, {tr.work.chapterCount.replace("{count}", String(chapterCount))}
      </p>
      {children}
    </WorkTile>
  );
}
