const EMAIL = /[^\s"'<>:(,]+@[^\s"'<>),]+\.[^\s"'<>),]+/g;
// Bağlantılardaki sıfırlama ve doğrulama kodları.
const QUERY = /\?[^\s"'<>]+/g;

/** Kayda veya hata takibine giden metinden e-posta ve bağlantı kodlarını siler. */
export function maskText(text: string): string {
  return text.replace(EMAIL, "[e-posta]").replace(QUERY, "?…");
}
