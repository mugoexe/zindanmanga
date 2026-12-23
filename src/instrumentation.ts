import type { Instrumentation } from "next";

// Bu dosya sunucu dışı ortam için de derlenir, o yüzden içe aktarmalar koşullu.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Node bir adrese bağlanmak için yalnızca 250 ms bekler. Yavaş ağda bot
  // koruması doğrulaması düşüyor, kullanıcı kayıt olamıyordu.
  const { setDefaultAutoSelectFamilyAttemptTimeout } = await import("node:net");
  setDefaultAutoSelectFamilyAttemptTimeout(2000);

  const { env } = await import("@/lib/env");
  if (env.NODE_ENV === "production") {
    const { routeConsoleToLog } = await import("@/lib/log");
    routeConsoleToLog();
  }
  if (env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    const { sentryOptions } = await import("@/lib/sentry-options");
    Sentry.init({ dsn: env.SENTRY_DSN, ...sentryOptions });
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { log } = await import("@/lib/log");
  const { countEvent } = await import("@/lib/event-counter");
  void countEvent("request_error");
  log.error("request.failed", {
    method: request.method,
    route: context.routePath,
    type: context.routeType,
    error,
  });
  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureRequestError(error, request, context);
  }
};
