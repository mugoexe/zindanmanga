"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import tr from "@/messages/tr.json";

const items = [
  { href: "/hesap", label: tr.account.profileTab },
  { href: "/hesap/listeler", label: tr.lists.tab },
  { href: "/hesap/bildirimler", label: tr.notifications.tab },
  { href: "/hesap/kararlar", label: tr.decisions.tab },
  { href: "/hesap/siparisler", label: tr.orders.tab },
  { href: "/hesap/cuzdan", label: tr.wallet.tab },
  { href: "/hesap/premium", label: tr.premium.tab },
  { href: "/hesap/adresler", label: tr.addresses.tab },
  { href: "/hesap/guvenlik", label: tr.account.securityTab },
  { href: "/hesap/veriler", label: tr.account.dataTab },
] as const;

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label={tr.account.nav}
      className="mt-6 overflow-x-auto border-b border-border"
    >
      <ul className="flex gap-6">
        {items.map(({ href, label }) => (
          <li key={href} className="shrink-0">
            <Link
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className="-mb-px flex h-11 items-center border-b-2 border-transparent font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
