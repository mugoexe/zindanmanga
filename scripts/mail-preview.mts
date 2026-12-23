// E-posta şablonlarının önizlemesi: pnpm mail:preview
// Her e-postanın HTML'ini mail-preview/ klasörüne yazar, tarayıcıda açılır.
import { mkdirSync, writeFileSync } from "node:fs";
import { mailHtml } from "@/lib/mail-html";
import tr from "@/messages/tr.json";

const url = "https://zindan.example/ornek?anahtar=abc";
const samples: Record<string, [string, string]> = {
  dogrulama: [tr.mail.verify.subject, tr.mail.verify.text],
  sifre: [tr.mail.reset.subject, tr.mail.reset.text],
  "var-olan-hesap": [tr.mail.existing.subject, tr.mail.existing.text],
  ozet: [
    tr.mail.digest.subject,
    tr.mail.digest.text.replace(
      "{items}",
      "- Tuz Haritacısı: Bölüm 4\n- 2 yorum yanıtı",
    ),
  ],
  telif: [
    tr.mail.copyright.subject.replace("{id}", "1a2b3c4d"),
    tr.mail.copyright.removed,
  ],
  jeton: [
    tr.mail.tokens.subject.replace("{tokens}", "350"),
    tr.mail.tokens.body
      .replace(/\{tokens\}/g, "350")
      .replace("{price}", "₺94,90"),
  ],
  ...Object.fromEntries(
    (
      ["received", "shipped", "refunded", "returnRejected", "invoice"] as const
    ).map((kind) => [
      `siparis-${kind}`,
      [
        tr.mail.order.subjects[kind],
        tr.mail.order[kind]
          .replace("{items}", "- Kara Kule posteri (50×70) × 1")
          .replace("{total}", "₺179,80")
          .replace(
            "{summary}",
            "Ara toplam: ₺149,90\nKargo: ₺29,90\nToplam: ₺179,80",
          )
          .replace(
            "{address}",
            "Ada Yılmaz\nÖrnek Mah. 1. Sok. No: 3\nBornova / İzmir\n05000000000",
          )
          .replace("{carrier}", tr.orders.carriers.yurtici)
          .replace("{tracking}", "YK123456789")
          .replace("{note}", "Ürün kullanılmış olarak geri geldi."),
      ] as [string, string],
    ]),
  ),
};

mkdirSync("mail-preview", { recursive: true });
for (const [name, [subject, text]] of Object.entries(samples)) {
  const filled = text.replace(/\{(\w+)\}/g, (_, key: string) =>
    key === "name"
      ? "Ayşe"
      : key === "id"
        ? "1a2b3c4d"
        : key === "note"
          ? "İhlal doğrulandı."
          : key === "number"
            ? "1042"
            : url,
  );
  writeFileSync(`mail-preview/${name}.html`, mailHtml(subject, filled));
}
console.log(`${Object.keys(samples).length} önizleme mail-preview/ içinde.`);
