"use client";

import { ErrorPage } from "@/components/errors/error-page";
import tr from "@/messages/tr.json";
import "./globals.css";

// Kök düzen bozulduğunda onun yerine geçer, bu yüzden kendi html'i var.
export default function GlobalError(
  props: React.ComponentProps<typeof ErrorPage>,
) {
  return (
    <html lang="tr" className="h-full">
      <body className="flex min-h-full flex-col">
        <title>{`${tr.errorPage.title} | ${tr.site.name}`}</title>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
