import type { Instrumentation } from "next";

// Bu dosya sunucu dışı ortam için de derlenir, o yüzden içe aktarmalar koşullu.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Node'a özgü modül ayrı dosyada: koşul eşitlik biçiminde yazılınca Edge
  // derlemesi bu dalı atar, "node:net" uyarısı çıkmaz.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { tuneNetwork } = await import("@/lib/node-network");
    tuneNetwork();
  }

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
