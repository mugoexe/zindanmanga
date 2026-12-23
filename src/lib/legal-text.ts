import tr from "@/messages/tr.json";

/**
 * Kayıtta kabul edilen kullanım şartları ve içerik kurallarının sürümü.
 * Bu metinler değişince yeni tarihe çekilir; hesaplar hangi sürümü kabul
 * ettiklerini saklar.
 */
export const SIGNUP_TERMS_VERSION = "2026-12-23";

export type LegalSlug = keyof typeof tr.legal.pages;

/** Yasal sayfanın düz metni (e-posta gibi kalıcı kopyalar için). */
export function legalPlainText(slug: LegalSlug): string {
  const page = tr.legal.pages[slug];
  return [
    page.title.toLocaleUpperCase("tr"),
    page.lead,
    ...page.sections.map((section) =>
      [section.title, ...section.items.map((item) => `- ${item}`)].join("\n"),
    ),
  ].join("\n\n");
}
