import { existsSync } from "node:fs";
import { TEST_VAPID } from "../tests/test-env";

// Hocaya gösterim gibi yerel demolar için ortam. Geliştirme verisine
// dokunmaz: kendi veritabanı (zindan_demo), Redis bölümü ve kovası vardır.

export const PORTS = { site: 3200, mailbox: 3201, payment: 3202, smtp: 3203 };
export const SITE = `http://localhost:${PORTS.site}`;

const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} tanımlı değil (.env).`);
  return value;
};

export function demoEnv(): Record<string, string> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const database = new URL(required("DATABASE_URL"));
  database.pathname = "/zindan_demo";
  const redis = new URL(required("REDIS_URL"));
  redis.pathname = "/2";
  // Kurulum bu üçünü boşaltır; uzaktaki bir sunucuya asla bağlanmasın.
  const storage = new URL(required("STORAGE_ENDPOINT"));
  for (const { hostname, searchParams } of [database, redis, storage]) {
    if (!LOCAL.includes(hostname) || searchParams.has("host")) {
      throw new Error("Demo yalnızca bu bilgisayardaki servislerle çalışır.");
    }
  }
  return {
    DATABASE_URL: database.toString(),
    REDIS_URL: redis.toString(),
    SEED_PASSWORD: required("SEED_PASSWORD"),
    STORAGE_ENDPOINT: required("STORAGE_ENDPOINT"),
    STORAGE_ACCESS_KEY: required("STORAGE_ACCESS_KEY"),
    STORAGE_SECRET_KEY: required("STORAGE_SECRET_KEY"),
    STORAGE_BUCKET: "zindan-demo",
    AUTH_URL: SITE,
    AUTH_SECRET: "yalnizca-yerel-demoda-kullanilan-gizli-olmayan-deger",
    EMAIL_SMTP_URL: `smtp://localhost:${PORTS.smtp}?ignoreTLS=true`,
    EMAIL_FROM: "Zindan Demo <demo@example.com>",
    ...TEST_VAPID,
    // Cloudflare'in her zaman geçen resmî test anahtarları.
    TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    // Testlerdeki sahte ödeme sağlayıcısı (tests/fake-iyzico.ts).
    IYZICO_BASE_URL: `http://localhost:${PORTS.payment}`,
    IYZICO_API_KEY: "sahte-api",
    IYZICO_SECRET_KEY: "sahte-gizli",
    CLAMAV_URL: "tcp://localhost:3310",
    // Kullanılmayanlar boş: .env ya da .env.production'daki gerçek değerler
    // demoya karışmasın.
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    SENTRY_DSN: "",
    STAFF_ALLOWED_IPS: "",
    CLOUDFLARE_ZONE_ID: "",
    CLOUDFLARE_PURGE_TOKEN: "",
    OPS_ALERT_EMAIL: "",
    BACKUP_S3_ENDPOINT: "",
    BACKUP_S3_BUCKET: "",
    BACKUP_S3_ACCESS_KEY: "",
    BACKUP_S3_SECRET_KEY: "",
  };
}

/** Betiklerin ortamı. Yerel denetimi NODE_ENV'e baktığı için geliştirme. */
export const scriptEnv = () => ({
  ...process.env,
  ...demoEnv(),
  NODE_ENV: "development" as const,
  // Tarayıcı yerelde kapalı; geliştirmede boş adres taramayı atlar.
  CLAMAV_URL: "",
});
