import { describe, expect, it } from "vitest";
import { mailHtml } from "@/lib/mail-html";
import tr from "@/messages/tr.json";

describe("mailHtml", () => {
  it("kullanıcı verisini kaçışlar", () => {
    const html = mailHtml(
      "Konu <b>",
      'Merhaba <script>alert("x")</script> & "tırnak"',
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp; &quot;tırnak&quot;");
    expect(html).toContain("<title>Konu &lt;b&gt;</title>");
  });

  it("tek başına duran ilk adresi düğme yapar, öbürlerini bağlantı", () => {
    const html = mailHtml(
      "Konu",
      "Merhaba,\n\nTıkla:\nhttps://site.test/a?x=1&y=2\n\nKapat:\nhttps://site.test/kapat",
    );
    expect(html).toContain(
      `<a href="https://site.test/a?x=1&amp;y=2" style="display:inline-block`,
    );
    expect(html.match(new RegExp(tr.mailLayout.action, "g"))).toHaveLength(1);
    expect(html).toContain('<a href="https://site.test/kapat"');
    expect(html).toContain('<p style="margin:0 0 16px">Kapat:</p>');
  });

  it("adres özniteliğin dışına taşamaz", () => {
    const html = mailHtml("K", 'https://site.test/"onmouseover="x');
    expect(html).not.toContain('"onmouseover="');
    expect(html).toContain("&quot;onmouseover=&quot;x");
  });

  it("mevcut tüm e-posta metinleri HTML'e dönüşür", () => {
    for (const mail of [tr.mail.verify, tr.mail.reset, tr.mail.existing]) {
      const html = mailHtml(
        mail.subject,
        mail.text.replace("{url}", "https://site.test/x"),
      );
      expect(html).toContain('href="https://site.test/x"');
      expect(html).not.toContain("{");
    }
  });
});
