import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Literata } from "next/font/google";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { ServiceWorker } from "@/components/offline/service-worker";
import { Toaster } from "@/components/ui/sonner";
import { env } from "@/lib/env";
import tr from "@/messages/tr.json";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin", "latin-ext"],
});

// Yalnızca okuma ekranlarında kullanılır, bu yüzden önceden yüklenmez.
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  preload: false,
});

export const metadata: Metadata = {
  // Paylaşım görselleri ve asıl adres tam bağlantı olmalı.
  metadataBase: new URL(env.AUTH_URL),
  title: { default: tr.site.name, template: `%s | ${tr.site.name}` },
  description: tr.site.description,
  // Sayfa kendi kartını vermezse bunlar ve opengraph-image.tsx kullanılır.
  openGraph: {
    type: "website",
    siteName: tr.site.name,
    locale: "tr_TR",
    title: tr.site.name,
    description: tr.site.description,
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9ecf3" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1120" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="tr"
      className={`${bricolage.variable} ${literata.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          {children}
          <Toaster containerAriaLabel={tr.common.notifications} />
          <ServiceWorker />
        </ThemeProvider>
      </body>
    </html>
  );
}
