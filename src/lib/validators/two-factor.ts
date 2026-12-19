import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.twoFactor.validation;

export const totpSchema = z.object({
  code: z
    .string(t.code)
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, t.code)),
});

export const backupCodeSchema = z.object({
  code: z.string(t.backup).trim().min(4, t.backup).max(40, t.backup),
});

export const passwordSchema = z.object({
  password: z.string(t.password).min(1, t.password).max(200, t.password),
});
