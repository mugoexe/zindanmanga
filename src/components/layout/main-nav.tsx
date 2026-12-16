"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath, navItems } from "@/components/layout/nav-items";
import tr from "@/messages/tr.json";

export function MainNav() {
  const pathname = usePathname();

  return (
    <nav aria-label={tr.layout.mainNav} className="hidden md:block">
      <ul className="flex gap-1">
        {navItems.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={
                isActivePath(pathname, item.href) ? "page" : undefined
              }
              className="flex h-10 items-center rounded-md px-3 font-medium text-muted-foreground decoration-2 underline-offset-8 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground aria-[current=page]:underline aria-[current=page]:decoration-primary"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
