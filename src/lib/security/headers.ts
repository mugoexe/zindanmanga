// next.config.ts tarafından okunur, uygulama kodu içe aktarmaz.

const TURNSTILE = "https://challenges.cloudflare.com";

/**
 * script-src içinde 'unsafe-inline' var, çünkü tek kullanımlık kod (nonce)
 * isteyen katı kural, önceden hazırlanan sayfalarla (cacheComponents)
 * çalışmıyor. Bu yüzden kullanıcı içeriğini asla ham HTML basmamak şart.
 */
export function contentSecurityPolicy(options: {
  dev: boolean;
  sentryDsn?: string;
  storageEndpoint?: string;
}): string {
  const sentry = options.sentryDsn ? [new URL(options.sentryDsn).origin] : [];
  const storage = options.storageEndpoint
    ? [new URL(options.storageEndpoint).origin]
    : [];
  const directives = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      TURNSTILE,
      // React'in geliştirme araçları ister.
      ...(options.dev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Stüdyo önizlemesi sayfa görsellerini imzalı adresle depodan okur.
    "img-src": ["'self'", "blob:", "data:", ...storage],
    "font-src": ["'self'"],
    // Sayfa görselleri tarayıcıdan doğrudan depoya yüklenir.
    "connect-src": ["'self'", TURNSTILE, ...sentry, ...storage],
    "frame-src": [TURNSTILE],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(
  options: Parameters<typeof contentSecurityPolicy>[0] & { noindex?: boolean },
): { key: string; value: string }[] {
  return [
    // Staging canlıyla aynı içeriği taşır; dizine girerse kopya sayılır.
    ...(options.noindex
      ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
      : []),
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // Tarayıcılar bunu yalnızca https yanıtında dikkate alır.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    // Şifre sıfırlama bağlantısındaki kod başka sitelere sızmasın.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
  ];
}
