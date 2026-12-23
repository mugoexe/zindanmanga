// Hukukçuya gönderilecek tek dosya: bütün yasal metinler ve onay cümleleri,
// sitede göründükleri hâliyle (messages/tr.json). Metin değişince yeniden üret.
//   pnpm legal:export > hukukcu-metinler.md
import tr from "../src/messages/tr.json" with { type: "json" };

const lines: string[] = [];
const out = (line = "") => lines.push(line);
const legal = tr.legal;

out("# Zindan: yasal metinler (hukukçu incelemesi için)");
out();
out(`${legal.updated}. Adresler: https://<alan adı>/yasal/<sayfa>.`);
out(`Her sayfanın altında: "${legal.draft}" ve "${legal.contact}"`);

for (const [slug, page] of Object.entries(legal.pages)) {
  out();
  out(`## ${page.title} (/yasal/${slug})`);
  out();
  out(page.lead);
  for (const section of page.sections) {
    out();
    out(`### ${section.title}`);
    out();
    for (const item of section.items) out(`- ${item}`);
  }
}

out();
out("## Onay ve bildirim cümleleri (göründükleri yerde)");
out();
// Metindeki {terms} gibi yerler sitede bağlantıdır; burada bağlantı adıyla.
const fill = (text: string, links: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => `"${links[key] ?? key}"`);
const signUp = tr.auth.signUpPage;
const consents: [string, string][] = [
  [
    "Kayıt formu, gönder düğmesinin altında (onay kutusu yok)",
    fill(signUp.consent, {
      terms: signUp.consentTerms,
      rules: signUp.consentRules,
      notice: signUp.consentNotice,
    }),
  ],
  [
    "Ödeme sayfası, zorunlu onay kutusu",
    fill(tr.checkout.terms, {
      pre: tr.checkout.termsPre,
      contract: tr.checkout.termsContract,
    }),
  ],
  ["Ödeme sayfası, gönder düğmesinin altında", tr.checkout.consent],
  ["Jeton satın alma, zorunlu onay kutusu", tr.wallet.waiver],
  ["Çerez bildirimi (ilk ziyarette)", tr.cookieNotice.text],
  ["+18 eser, yaş kapısı (doğum tarihi sorulur)", tr.ageGate.hint],
];
for (const [where, text] of consents) out(`- **${where}:** ${text}`);

process.stdout.write(`${lines.join("\n")}\n`);
