import { z } from "@/lib/zod";
import { PASSWORD_MAX, signUpSchema } from "@/lib/validators/auth";
import { multiLine, singleLine } from "@/lib/validators/text";
import tr from "@/messages/tr.json";

const t = tr.account.validation;

export const BIO_MAX = 500;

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
  name: singleLine(50, t.name),
  bio: multiLine(BIO_MAX, t.bio),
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

/** Ekrandaki silme formu: şifre ve açık onay. */
export const deleteAccountSchema = z.object({
  password: z
    .string(tr.account.data.validation.password)
    .min(1, tr.account.data.validation.password)
    .max(PASSWORD_MAX),
  confirm: z.literal("on", tr.account.data.validation.confirm),
});
