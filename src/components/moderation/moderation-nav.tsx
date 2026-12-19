"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import tr from "@/messages/tr.json";

const t = tr.moderation;

const items = [
  { href: "/moderasyon", label: t.queue },
  { href: "/moderasyon/onay", label: t.review.tab },
  { href: "/moderasyon/telif", label: tr.copyright.queue.tab },
  { href: "/moderasyon/itirazlar", label: t.appeals },
];

export function ModerationNav() {
  const pathname = usePathname();
  return (
    <nav aria-label={t.nav} className="mt-6 border-b border-border">
      <ul className="flex gap-6">
        {items.map(({ href, label }) => {
          const isCurrent =
            href === "/moderasyon"
              ? pathname === href || pathname.startsWith("/moderasyon/sikayet")
              : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className="-mb-px flex h-11 items-center border-b-2 border-transparent font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
