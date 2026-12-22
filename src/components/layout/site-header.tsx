import { ShoppingBagIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/layout/account-menu";
import { MainNav } from "@/components/layout/main-nav";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button-link";
import { Skeleton } from "@/components/ui/skeleton";
import tr from "@/messages/tr.json";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link
          href="/"
          className="rounded-md text-2xl font-extrabold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {tr.site.name}
        </Link>
        <MainNav />
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <ButtonLink
            href="/sepet"
            variant="ghost"
            size="icon"
            aria-label={tr.cart.open}
          >
            <ShoppingBagIcon aria-hidden />
          </ButtonLink>
          <Suspense fallback={<Skeleton className="h-8 w-20" />}>
            <AccountMenu />
          </Suspense>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
