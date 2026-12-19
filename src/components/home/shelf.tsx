import Link from "next/link";
import { useId } from "react";
import { WorkShelf } from "@/components/work/work-grid";
import tr from "@/messages/tr.json";

const t = tr.home.shelves;

export function Shelf({
  title,
  href,
  children,
}: {
  title: string;
  /** "Hepsini gör" bağlantısı. */
  href?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="text-2xl font-semibold tracking-tight">
          {title}
        </h2>
        {href && (
          <Link
            href={href}
            aria-label={t.allOf.replace("{shelf}", title)}
            className="rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t.all}
          </Link>
        )}
      </div>
      <WorkShelf>{children}</WorkShelf>
    </section>
  );
}
