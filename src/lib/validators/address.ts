import { singleLine } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.addresses.validation;

/** Kullanıcı başına en fazla adres. */
export const ADDRESS_LIMIT = 10;

/**
 * Türkiye telefon numarası: "0532 123 45 67", "+90 532 1234567", "5321234567".
 * "05321234567" biçiminde saklanır.
 */
export function normalizePhone(value: string): string | null {
  const digits = value.replace(/[\s()+-]/g, "");
  const match = /^(?:90|0)?([2-5]\d{9})$/.exec(digits);
  return match ? `0${match[1]}` : null;
}

export const addressSchema = z.object({
  label: singleLine(40, t.label),
  fullName: singleLine(100, t.fullName),
  phone: z
    .string(t.phone)
    .transform((value) => normalizePhone(value))
    .pipe(z.string(t.phone)),
  city: singleLine(60, t.city),
  district: singleLine(60, t.district),
  line: singleLine(300, t.line),
  postalCode: z
    .string()
    .trim()
    .regex(/^(\d{5})?$/, t.postalCode)
    .optional()
    .transform((value) => value || undefined),
  isDefault: z.preprocess(
    (value) => value === "on" || value === true,
    z.boolean(),
  ),
});

export type AddressInput = z.output<typeof addressSchema>;
