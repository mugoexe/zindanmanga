import { Suspense } from "react";
import { AnnouncementBanner } from "@/components/layout/announcement-banner";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import tr from "@/messages/tr.json";

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#icerik"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {tr.layout.skipToContent}
      </a>
      <CookieNotice />
      <Suspense>
        <AnnouncementBanner />
      </Suspense>
      <SiteHeader />
      <main
        id="icerik"
        tabIndex={-1}
        className="flex flex-1 flex-col outline-none"
      >
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
