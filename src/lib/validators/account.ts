import { z } from "zod";
import { PASSWORD_MAX, signUpSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

const t = tr.account.validation;

export const BIO_MAX = 500;

// Denetim karakterleri, sıfır genişlikliler ve yazı yönünü çeviren işaretler:
// bunlarla başkasının adı birebir taklit edilebilir.
const HIDDEN_CHARS =
  /[\p{Cc}\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/u;

const link = z
  .url({
    protocol: /^https$/,
    hostname: z.regexes.domain,
    error: t.link,
    abort: true,
  })
  .max(200, t.link)
  // "https://taninan.com@kotu.com" yanıltıcıdır.
  .refine((value) => !new URL(value).username, t.link);

export const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, t.name)
    .max(50, t.name)
    .refine((value) => !HIDDEN_CHARS.test(value), t.nameChars),
  bio: z
    .string()
    // Tarayıcı formda satır sonunu iki karakter gönderir.
    .transform((value) => value.replaceAll("\r\n", "\n").trim())
    .pipe(z.string().max(BIO_MAX, t.bio)),
  links: z
    .string()
    .max(2000, t.linkCount)
    .transform((value) => [
      ...new Set(
        value
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(link).max(5, t.linkCount)),
});

export const usernameSchema = signUpSchema.pick({ username: true });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, tr.auth.validation.passwordRequired),
  password: signUpSchema.shape.password,
});

export const closeAccountSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX),
});
