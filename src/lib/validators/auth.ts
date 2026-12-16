import { z } from "zod";
import tr from "@/messages/tr.json";

// Zod hızlanmak için eval dener, CSP bunu engeller. Şemalardan önce kapatılmalı.
z.config({ jitless: true });

const t = tr.auth.validation;

// Site yetkilisi sanılabilecek adlar.
const RESERVED_USERNAMES = new Set([
  "admin",
  "destek",
  "editor",
  "moderator",
  "root",
  "shvazar",
  "sistem",
  "yonetici",
  "yonetim",
  "zindan",
]);

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const email = z
  .string()
  .trim()
  .max(254, t.email)
  .pipe(z.email({ error: t.email }));

// Veritabanındaki User_username_format kuralıyla aynı.
const username = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{3,20}$/, t.username)
  .refine(
    (value) => !RESERVED_USERNAMES.has(value.toLowerCase()),
    t.usernameReserved,
  );

const newPassword = z
  .string()
  .min(PASSWORD_MIN, t.passwordMin)
  .max(PASSWORD_MAX, t.passwordMax);

export const signUpSchema = z.object({
  username,
  email,
  password: newPassword,
});

export const signInSchema = z.object({
  email,
  password: z
    .string()
    .min(1, t.passwordRequired)
    .max(PASSWORD_MAX, t.passwordMax),
});

export const emailSchema = z.object({ email });

export const resetPasswordSchema = z.object({ password: newPassword });
