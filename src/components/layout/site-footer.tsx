import Link from "next/link";
import tr from "@/messages/tr.json";

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <span>{tr.site.name}</span>
          <Link
            href="/kurallar"
            className="underline underline-offset-4 hover:text-foreground"
          >
            {tr.layout.rules}
          </Link>
          <Link
            href="/telif"
            className="underline underline-offset-4 hover:text-foreground"
          >
            {tr.layout.copyright}
          </Link>
        </p>
        <a
          href="https://shvazar.com"
          className="underline underline-offset-4 hover:text-foreground"
        >
          {tr.layout.company}
        </a>
      </div>
    </footer>
  );
}
