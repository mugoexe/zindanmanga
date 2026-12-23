"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import tr from "@/messages/tr.json";

const t = tr.admin;

const items = [
  { href: "/admin", label: t.tabs.overview },
  { href: "/admin/kullanicilar", label: t.tabs.users },
  { href: "/admin/icerik", label: t.tabs.content },
  { href: "/admin/duyurular", label: t.tabs.announcements },
  { href: "/admin/magaza", label: t.tabs.shop },
  { href: "/admin/siparisler", label: t.tabs.orders },
  { href: "/admin/odemeler", label: t.tabs.payouts },
  { href: "/admin/mutabakat", label: t.tabs.reconciliation },
  { href: "/admin/tanitimlar", label: t.tabs.promos },
  { href: "/moderasyon", label: t.tabs.moderation },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={t.nav}
      className="mt-6 overflow-x-auto border-b border-border"
    >
      <ul className="flex gap-6">
        {items.map(({ href, label }) => {
          const isCurrent =
            href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="shrink-0">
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
