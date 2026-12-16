import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

// Denetim karakterleri, sıfır genişlikliler ve yazı yönünü çeviren işaretler:
// bunlarla başkasının adı birebir taklit edilebilir.
const HIDDEN_CHARS =
  /[\p{Cc}\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/u;

export function stripHidden(value: string): string {
  return value.replace(new RegExp(HIDDEN_CHARS, "gu"), "");
}

/** Ad ve başlık gibi boş kalamayan tek satırlık metin. */
export function singleLine(max: number, error: string) {
  return z
    .string(error)
    .trim()
    .min(1, error)
    .max(max, error)
    .refine(
      (value) => !HIDDEN_CHARS.test(value),
      tr.account.validation.nameChars,
    );
}

/** Boş kalabilen çok satırlı düz metin. */
export function multiLine(max: number, error: string) {
  return (
    z
      .string()
      // Tarayıcı formda satır sonunu iki karakter gönderir.
      .transform((value) =>
        value
          .replaceAll("\r\n", "\n")
          // Boş karakter gibi denetim karakterleri veritabanına yazılamaz.
          .replace(/[^\P{Cc}\n\t]/gu, "")
          .trim(),
      )
      .pipe(z.string().max(max, error))
  );
}
