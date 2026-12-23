import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { captcha, twoFactor, username } from "better-auth/plugins";
import { Role, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { restoreAccount } from "@/server/account-restore";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { recordAudit } from "@/lib/audit";
import { sendMail } from "@/lib/mail";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import {
  accountKey,
  consumeRateLimit,
  resetRateLimit,
  type RateLimitRule,
} from "@/lib/security/rate-limit";
import {
  emailSchema,
  PASSWORD_MAX,
  PASSWORD_MIN,
  signUpSchema,
} from "@/lib/validators/auth";
import { SIGNUP_TERMS_VERSION } from "@/lib/legal-text";
import tr from "@/messages/tr.json";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

// Aynı hesaba farklı IP'lerden yapılan denemeler için. IP sınırı aşağıda.
const ACCOUNT_LIMITS: Record<string, RateLimitRule> = {
  "/sign-in/email": { window: 15 * 60, max: 20 },
  "/sign-up/email": { window: HOUR, max: 5 },
  "/request-password-reset": { window: HOUR, max: 5 },
  "/send-verification-email": { window: HOUR, max: 5 },
};

const signUpBodySchema = signUpSchema.extend({
  name: signUpSchema.shape.username,
});

async function limitByAccount(path: string, body: unknown): Promise<void> {
  const rule = ACCOUNT_LIMITS[path];
  const parsed = emailSchema.safeParse(body);
  if (!rule || !parsed.success) return;

  const { allowed } = await consumeRateLimit(
    accountKey(path, parsed.data.email),
    rule,
  );
  if (!allowed) {
    throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_REQUESTS" });
  }
}

const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      }
    : undefined;

export const isGoogleEnabled = google !== undefined;

export const auth = betterAuth({
  appName: tr.site.name,
  baseURL: env.AUTH_URL,
  secret: env.AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql", transaction: true }),
  telemetry: { enabled: false },
  logger: {
    log: (level, message, ...details) =>
      log[level]("auth", { message, details }),
  },

  // Profil src/server/profile.ts üzerinden değişir. Kullanıcı adıyla
  // giriş, hesap bazlı deneme sınırını aşmasın diye kapalı.
  disabledPaths: [
    "/update-user",
    "/is-username-available",
    "/sign-in/username",
  ],

  user: {
    additionalFields: {
      // input: false → istemci bu alanları gönderemez.
      role: {
        type: Object.values(Role),
        defaultValue: Role.READER,
        input: false,
      },
      status: {
        type: Object.values(UserStatus),
        defaultValue: UserStatus.ACTIVE,
        input: false,
        returned: false,
      },
      deletedAt: {
        type: "date",
        required: false,
        input: false,
        returned: false,
      },
      termsAcceptedAt: {
        type: "date",
        required: false,
        input: false,
        returned: false,
      },
      termsVersion: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
    // Doğrulama zorunluyken kayıt, e-posta zaten kayıtlıysa da aynı yanıtı verir.
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: HOUR,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
    sendResetPassword: ({ user, url }) =>
      sendMail({
        to: user.email,
        subject: tr.mail.reset.subject,
        text: tr.mail.reset.text.replace("{url}", () => url),
      }),
    onExistingUserSignUp: ({ user }) =>
      sendMail({
        to: user.email,
        subject: tr.mail.existing.subject,
        text: tr.mail.existing.text.replace(
          "{url}",
          () => new URL("/sifremi-unuttum", env.AUTH_URL).href,
        ),
      }),
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    // Başkasının adresiyle açılan hesaba, adres sahibi fark etmeden girmesin.
    autoSignInAfterVerification: false,
    expiresIn: HOUR,
    sendVerificationEmail: ({ user, url }) =>
      sendMail({
        to: user.email,
        subject: tr.mail.verify.subject,
        text: tr.mail.verify.text.replace("{url}", () => {
          // Nereden istenirse istensin bağlantı aynı sonuç sayfasına gider.
          const link = new URL(url);
          link.searchParams.set("callbackURL", "/e-posta-dogrulandi");
          return link.href;
        }),
      }),
  },

  ...(google && { socialProviders: { google } }),
  account: { encryptOAuthTokens: true },
  verification: { storeIdentifier: "hashed" },
  session: { expiresIn: 30 * DAY, updateAge: DAY },

  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customStorage: { consume: consumeRateLimit },
    // Mobil ağlarda çok kişi aynı IP'yi paylaşır, sınırlar buna göre geniş.
    customRules: {
      "/sign-in/*": { window: 60, max: 20 },
      "/sign-up/*": { window: HOUR, max: 20 },
      "/request-password-reset": { window: 60, max: 5 },
      "/reset-password": { window: 60, max: 10 },
      "/change-password": { window: 60, max: 10 },
      "/send-verification-email": { window: 60, max: 5 },
      "/two-factor/*": { window: 60, max: 10 },
    },
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      await limitByAccount(ctx.path, ctx.body);

      if (ctx.path === "/sign-up/email") {
        // Yalnızca beklenen alanlar kabul edilir; ad, kullanıcı adıyla aynı başlar.
        const parsed = signUpBodySchema.strict().safeParse(ctx.body);
        if (!parsed.success || parsed.data.name !== parsed.data.username) {
          throw new APIError("BAD_REQUEST", { code: "INVALID_INPUT" });
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      // Başarılı giriş, hesabın deneme sayacını sıfırlar.
      const email = ctx.context.newSession?.user.email;
      if (ctx.path === "/sign-in/email" && email) {
        await resetRateLimit(accountKey(ctx.path, email));
      }
      const userId = ctx.context.session?.user.id;
      if (ctx.path === "/two-factor/disable" && userId) {
        await recordAudit(userId, "TWO_FACTOR_DISABLED", "USER", userId);
      }
    }),
  },

  databaseHooks: {
    user: {
      create: {
        // Google'dan gelen ad sütundan uzun olabilir. Görseli alınmaz: sayfayı
        // açan herkesin tarayıcısı Google'a istek atardı.
        // Kayıt formunda ve Google düğmesinin altında onay cümlesi gösterilir;
        // kabul edilen sürüm hesapla saklanır.
        before: async (user) => ({
          data: {
            name: user.name.trim().slice(0, 50) || "Okur",
            image: null,
            termsAcceptedAt: new Date(),
            termsVersion: SIGNUP_TERMS_VERSION,
          },
        }),
      },
    },
    session: {
      create: {
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { status: true, deletedAt: true, purgedAt: true },
          });
          if (user?.status !== UserStatus.ACTIVE || user.purgedAt) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_UNAVAILABLE" });
          }
          // Silinen hesap bekleme süresinde girişle geri açılır.
          if (user.deletedAt && !(await restoreAccount(session.userId))) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_UNAVAILABLE" });
          }
        },
      },
    },
  },

  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 20,
      displayUsername: false,
    }),
    // Giriş formu "bu cihaza güven" göndermez: ekip her girişte kod girer.
    twoFactor({ issuer: tr.site.name }),
    captcha({
      provider: "cloudflare-turnstile",
      secretKey: env.TURNSTILE_SECRET_KEY,
      endpoints: ["/sign-up/email"],
    }),
  ],

  advanced: {
    cookiePrefix: "zindan",
    // Varsayılan, test ortamında denetimi atlar. Her ortamda açık kalsın.
    disableOriginCheck: false,
    disableCSRFCheck: false,
    // Kayıtlı e-postaya verilen sahte yanıttaki kimlik de aynı biçimde olur.
    database: { generateId: () => randomUUID() },
    // E-posta gönderimi beklenmez: yanıt süresi hesabın varlığını belli etmez.
    backgroundTasks: {
      handler: (task) => {
        task.catch((error: unknown) =>
          log.error("auth.background_failed", { error }),
        );
      },
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
