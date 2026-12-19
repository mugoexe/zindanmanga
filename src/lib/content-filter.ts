import { foldText } from "@/lib/search";

// Yasaklı ifade eşleştirmesi. Saf işlevler: hem kayıtta hem denetimde aynı
// sadeleştirme kullanılır.

/** Harf yerine kullanılan rakam ve işaretler. */
const LOOKALIKES: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "@": "a",
  $: "s",
  "!": "i",
};

/** Bu kadar kısa ifade kelimenin içinde aranmaz: "am" her yerde geçer. */
const WHOLE_WORD_BELOW = 4;

const replaceLookalikes = (text: string) =>
  text.replace(/[01345780@$!]/g, (char) => LOOKALIKES[char] ?? char);

/** "Saaalakk" → "salak": art arda yinelenen harfler teke iner. */
const squeeze = (text: string) => text.replace(/(\p{L})\1+/gu, "$1");

/** Listeye eklenirken ve aranırken ifadenin hâli. */
export function normalizeTerm(term: string): string {
  return squeeze(
    foldText(replaceLookalikes(term.toLocaleLowerCase("tr"))),
  ).replace(/[^\p{L}]/gu, "");
}

export function prepareText(text: string) {
  const words = squeeze(
    foldText(replaceLookalikes(text.toLocaleLowerCase("tr"))),
  )
    .split(" ")
    .filter(Boolean);
  return {
    words: new Set(words.map((word) => word.replace(/[^\p{L}]/gu, ""))),
    // "s a l a k" ve "s.a.l.a.k" gibi araya konan boşlukları yakalar.
    // Birleşince yan yana gelen aynı harfler de teke iner ("e e" → "e").
    compact: squeeze(words.join("").replace(/[^\p{L}]/gu, "")),
  };
}

export interface Term {
  term: string;
  action: "BLOCK" | "REVIEW";
}

/** Metinde geçen en ağır işlem: önce engelle, sonra moderatöre gönder. */
export function matchTerms(
  texts: string[],
  terms: Term[],
): "BLOCK" | "REVIEW" | null {
  const prepared = texts.filter(Boolean).map(prepareText);
  let result: "BLOCK" | "REVIEW" | null = null;
  for (const { term, action } of terms) {
    if (!term) continue;
    const found = prepared.some(({ words, compact }) =>
      term.length < WHOLE_WORD_BELOW ? words.has(term) : compact.includes(term),
    );
    if (!found) continue;
    if (action === "BLOCK") return "BLOCK";
    result = "REVIEW";
  }
  return result;
}
