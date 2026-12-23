import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    REDIS_URL: z.url(),
    AUTH_SECRET: z.string().min(32),
    AUTH_URL: z.url(),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    EMAIL_SMTP_URL: optional,
    EMAIL_FROM: optional,
    STORAGE_ENDPOINT: z.url(),
    STORAGE_BUCKET: z.string().min(1),
    STORAGE_ACCESS_KEY: z.string().min(1),
    STORAGE_SECRET_KEY: z.string().min(1),
    SENTRY_DSN: optional.pipe(z.url().optional()),
    TURNSTILE_SITE_KEY: z.string().min(1),
    TURNSTILE_SECRET_KEY: z.string().min(1),
    // Ekip ekranlarının açılabileceği IP adresleri, virgülle. Boşsa her yerden.
    STAFF_ALLOWED_IPS: optional,
    // ClamAV adresi, tcp://sunucu:3310.
    CLAMAV_URL: optional.pipe(z.url().optional()),
    // Kaldırılan eserin görsellerini CDN'den silmek için. İkisi de boşsa
    // kopyalar imza süresi (en çok 1 saat) dolunca düşer.
    CLOUDFLARE_ZONE_ID: optional,
    CLOUDFLARE_PURGE_TOKEN: optional,
    // iyzico. Anahtarlar boşsa ödeme kapalıdır, sepet çalışmaya devam eder.
    IYZICO_BASE_URL: optional
      .pipe(z.url().optional())
      .transform((value) => value ?? "https://sandbox-api.iyzipay.com"),
    // İzleme alarmlarının gideceği adres. Boşsa alarmlar yalnızca günlüğe yazılır.
    OPS_ALERT_EMAIL: optional.pipe(z.email().optional()),
    // Depodaki özgün sayfa dosyaları bu sınırı aşınca alarm (GB).
    STORAGE_BUDGET_GB: optional
      .transform((value) => value ?? "50")
      .pipe(z.coerce.number<string>().positive()),
    IYZICO_API_KEY: optional,
    IYZICO_SECRET_KEY: optional,
    // Sunucu dışı yedek kovası. Tanımlıysa worker yedeğin tazeliğini denetler.
    BACKUP_S3_ENDPOINT: optional.pipe(z.url().optional()),
    BACKUP_S3_BUCKET: optional,
    BACKUP_S3_ACCESS_KEY: optional,
    BACKUP_S3_SECRET_KEY: optional,
    BACKUP_S3_PREFIX: optional.transform((value) => value ?? "db/"),
    // Son yedek bundan eskiyse alarm (saat). Gece yedeği + 2 saat pay.
    // Tarayıcı bildirimi (Web Push). Üretmek için `pnpm push:keys`. Üçü de
    // boşsa tarayıcı bildirimi kapalıdır, site içi bildirim çalışır.
    VAPID_PUBLIC_KEY: optional,
    VAPID_PRIVATE_KEY: optional,
    // İletişim adresi, bildirim servisleri sorun olursa buna yazar.
    VAPID_SUBJECT: optional.pipe(
      z
        .string()
        .regex(/^(mailto:|https:\/\/)/)
        .optional(),
    ),
    BACKUP_MAX_AGE_HOURS: optional
      .transform((value) => value ?? "26")
      .pipe(z.coerce.number<string>().positive()),
  })
  .refine(
    (env) => {
      const set = [
        env.BACKUP_S3_ENDPOINT,
        env.BACKUP_S3_BUCKET,
        env.BACKUP_S3_ACCESS_KEY,
        env.BACKUP_S3_SECRET_KEY,
      ].filter(Boolean).length;
      return set === 0 || set === 4;
    },
    {
      path: ["BACKUP_S3_BUCKET"],
      error:
        "BACKUP_S3_ENDPOINT, _BUCKET, _ACCESS_KEY ve _SECRET_KEY birlikte verilmeli",
    },
  )
  .refine(
    (env) =>
      [env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT].filter(
        Boolean,
      ).length %
        3 ===
      0,
    {
      path: ["VAPID_PRIVATE_KEY"],
      error: "VAPID_PUBLIC_KEY, _PRIVATE_KEY ve _SUBJECT birlikte verilmeli",
    },
  )
  .refine(
    (env) => Boolean(env.IYZICO_API_KEY) === Boolean(env.IYZICO_SECRET_KEY),
    {
      path: ["IYZICO_SECRET_KEY"],
      error: "IYZICO_API_KEY ile birlikte verilmeli",
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== "production" ||
      env.IYZICO_BASE_URL.startsWith("https:") ||
      // Canlı derlemesiyle çalışan uçtan uca testlerin sahte sağlayıcısı.
      /^http:\/\/localhost(:|\/|$)/.test(env.IYZICO_BASE_URL),
    { path: ["IYZICO_BASE_URL"], error: "Canlıda https olmalı" },
  )
  // Canlıda yüklenen görseller taranmadan yayına girmez.
  .refine((env) => env.NODE_ENV !== "production" || env.CLAMAV_URL, {
    path: ["CLAMAV_URL"],
    error: "Canlıda zorunlu",
  })
  // Geliştirmede e-postalar konsola yazılır, canlıda gerçekten gitmeli.
  .refine(
    (env) =>
      env.NODE_ENV !== "production" || (env.EMAIL_SMTP_URL && env.EMAIL_FROM),
    { path: ["EMAIL_SMTP_URL"], error: "Canlıda EMAIL_FROM ile zorunlu" },
  )
  // Oturum çerezi yalnızca https adresinde Secure olur.
  .refine(
    ({ NODE_ENV, AUTH_URL }) =>
      NODE_ENV !== "production" ||
      /^https:|^http:\/\/localhost(:|\/|$)/.test(AUTH_URL),
    { path: ["AUTH_URL"], error: "Canlıda https olmalı" },
  );

const result = schema.safeParse(process.env);
if (!result.success) {
  const keys = result.error.issues.map((issue) => issue.path.join("."));
  // Yalnızca ad yazılır, değer asla.
  throw new Error(`Eksik veya hatalı ortam değişkeni: ${keys.join(", ")}`);
}

export const env = result.data;
