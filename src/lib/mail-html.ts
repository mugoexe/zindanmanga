import tr from "@/messages/tr.json";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

// Kaçışlanmış metindeki http(s) adresleri. Tırnak ve köşeli parantez kaçışlı
// olduğundan adres bir özniteliğin dışına taşamaz.
const URL_PATTERN = /https?:\/\/[^\s<]+/g;
const ACCENT = "#5b4fd6";

function linkify(escaped: string): string {
  return escaped.replace(
    URL_PATTERN,
    (url) =>
      `<a href="${url}" style="color:${ACCENT};word-break:break-all">${url}</a>`,
  );
}

/** Tek başına bir satırda duran ilk adres düğme olur (asıl eylem). */
function paragraph(block: string, isAction: boolean): string {
  const escaped = escape(block);
  if (isAction) {
    return `<p style="margin:24px 0"><a href="${escaped}" style="display:inline-block;background:${ACCENT};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${escape(tr.mailLayout.action)}</a></p><p style="margin:0 0 16px;font-size:13px;color:#5f6170">${escape(tr.mailLayout.fallback)}<br>${linkify(escaped)}</p>`;
  }
  return `<p style="margin:0 0 16px">${linkify(escaped).replace(/\n/g, "<br>")}</p>`;
}

/**
 * Düz metin e-postanın HTML sürümü. Metin olduğu gibi kaçışlanır, yalnızca
 * paragraf, satır sonu ve bağlantı eklenir; kullanıcı verisi HTML olarak işlenmez.
 */
export function mailHtml(subject: string, text: string): string {
  const blocks = text.trim().split(/\n{2,}/);
  let actionUsed = false;
  const body = blocks
    .map((block) => {
      const lines = block.split("\n");
      const urlLine = lines.findIndex((line) => /^https?:\/\/\S+$/.test(line));
      if (urlLine === -1) return paragraph(block, false);
      // "Şuna tıkla:\nhttps://..." gibi bloklar: açıklama ve düğme.
      const isAction = !actionUsed;
      actionUsed = true;
      const before = lines.slice(0, urlLine).join("\n");
      const after = lines.slice(urlLine + 1).join("\n");
      return [
        before && paragraph(before, false),
        paragraph(lines[urlLine] ?? "", isAction),
        after && paragraph(after, false),
      ].join("");
    })
    .join("");

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f3f7">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f3f7">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:12px">
<tr><td style="padding:24px 32px;background:#12142b;border-radius:12px 12px 0 0;color:#ffffff;font:700 20px/1.2 Arial,Helvetica,sans-serif">${escape(tr.site.name)}</td></tr>
<tr><td style="padding:32px;color:#1d1e2c;font:16px/1.6 Arial,Helvetica,sans-serif">${body}</td></tr>
<tr><td style="padding:0 32px 24px;color:#5f6170;font:12px/1.5 Arial,Helvetica,sans-serif">${escape(tr.mailLayout.footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
