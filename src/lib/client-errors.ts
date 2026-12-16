// Next.config.ts, SENTRY_DSN değerini derlerken buraya yazar. Boşsa Sentry
// tarayıcıya hiç indirilmez.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

async function loadSentry() {
  const [Sentry, { sentryOptions }] = await Promise.all([
    import("@sentry/nextjs"),
    import("@/lib/sentry-options"),
  ]);
  if (!Sentry.isInitialized()) Sentry.init({ dsn, ...sentryOptions });
  return Sentry;
}

export async function startErrorReporting(): Promise<void> {
  if (dsn) await loadSentry();
}

export async function reportError(error: unknown): Promise<void> {
  // digest varsa hata sunucuda oldu ve orada bildirildi.
  if (!dsn || (error instanceof Error && "digest" in error)) return;
  (await loadSentry()).captureException(error);
}
