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

export function WorkCard({
  href,
  title,
  coverKey,
  genre,
  chapterCount,
  children,
}: {
  href: string;
  title: string;
  coverKey: string | null;
  genre: string;
  chapterCount: number;
  children?: React.ReactNode;
}) {
  return (
    <li className="min-w-0">
      <Link
        href={href}
        className="group block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <WorkCover
          title={title}
          coverKey={coverKey}
          sizes="(min-width: 640px) 200px, 50vw"
        />
        <span className="mt-3 line-clamp-2 font-semibold wrap-break-word underline-offset-4 group-hover:underline">
          {title}
        </span>
      </Link>
      <p className="mt-1 text-sm text-muted-foreground">
        {genre}, {tr.work.chapterCount.replace("{count}", String(chapterCount))}
      </p>
      {children}
    </li>
  );
}
