import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security/headers";
import { isStagingUrl } from "./src/lib/site-env";

const sentryDsn = process.env.SENTRY_DSN;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Sentry adresi tarayıcı koduna ve CSP'ye derlerken yazılır.
  env: { NEXT_PUBLIC_SENTRY_DSN: sentryDsn ?? "" },
  headers: async () => [
    {
      source: "/:path*",
      headers: securityHeaders({
        dev: process.env.NODE_ENV === "development",
        sentryDsn,
        storageEndpoint: process.env.STORAGE_ENDPOINT,
        noindex: isStagingUrl(process.env.AUTH_URL),
      }),
    },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Profil görseli en fazla 5 MB, kalanı form verisinin payı.
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
