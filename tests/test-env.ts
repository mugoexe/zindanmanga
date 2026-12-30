import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

/** Yalnızca test ve yerel demo için üretilmiş VAPID çifti; canlıda kullanılmaz. */
export const TEST_VAPID = {
  VAPID_PUBLIC_KEY:
    "BD7Km6BfAGVqR7AQeT6Ahz51TdiiyjpOr2rQP1QrzmB43zupKLq5ALVdKmyTbQbNyozUnu2rDdTS4fM-nP76I3k",
  VAPID_PRIVATE_KEY: "Gu9nOlN9rqoDaK9-dVk5cM8YWh18-wXHw70a0Xggnkw",
  VAPID_SUBJECT: "mailto:destek@example.com",
};

/** Testlerin ortamı. Geliştirme verisine dokunmamak için ayrı veritabanları ister. */
export function testEnv(baseUrl: string, smtpPort: number, iyzicoPort = 3127) {
  const database = process.env.TEST_DATABASE_URL;
  const redis = process.env.TEST_REDIS_URL;
  if (!database || !new URL(database).pathname.endsWith("_test")) {
    throw new Error(
      "TEST_DATABASE_URL, adı _test ile biten veritabanı olmalı.",
    );
  }
  if (!redis || ["", "/", "/0"].includes(new URL(redis).pathname)) {
    throw new Error("TEST_REDIS_URL, 0 dışında bir Redis veritabanı olmalı.");
  }
  return {
    DATABASE_URL: database,
    REDIS_URL: redis,
    AUTH_URL: baseUrl,
    AUTH_SECRET: "yalnizca-testlerde-kullanilan-gizli-olmayan-deger",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    EMAIL_SMTP_URL: `smtp://localhost:${smtpPort}?ignoreTLS=true`,
    EMAIL_FROM: "Zindan <test@example.com>",
    STORAGE_ENDPOINT: "http://localhost:9000",
    STORAGE_BUCKET: "zindan-test",
    STORAGE_ACCESS_KEY: "zindan",
    STORAGE_SECRET_KEY: "zindan_yerel",
    SENTRY_DSN: "",
    // Web süreci taramaz; canlı derlemesinin ortam denetimi için.
    CLAMAV_URL: "tcp://localhost:3310",
    // Cloudflare'in her zaman geçen resmî test anahtarları.
    TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    ...TEST_VAPID,
    // Uçtan uca testlerin sahte iyzico'su (tests/fake-iyzico.ts).
    IYZICO_BASE_URL: `http://localhost:${iyzicoPort}`,
    IYZICO_API_KEY: "sahte-api",
    IYZICO_SECRET_KEY: "sahte-gizli",
  };
}
