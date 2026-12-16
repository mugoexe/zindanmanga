// Arama metni hem kaydedilirken hem aranırken aynı biçimde sadeleştirilir:
// "Işığın Gölgesi" ve "isigin golgesi" aynı metne dönüşür.

const WORDS_MAX = 5;

/** Küçük harf, aksansız, yalnızca harf ve rakam. Latin dışı yazılar kalır. */
export function foldText(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Aranan kelimeler. LIKE'ın özel karakterleri (% ve _) burada elenmiş olur. */
export function searchWords(query: string): string[] {
  return [...new Set(foldText(query).split(" "))]
    .filter(Boolean)
    .slice(0, WORDS_MAX);
}

/**
 * Kelimenin tek harf hatalı yazılmış olabileceği LIKE kalıpları: yanlış harf,
 * fazla harf, eksik harf, yer değiştirmiş iki harf. `_` herhangi bir harftir.
 * Çok kısa ve çok uzun kelimede hata aranmaz.
 */
export function typoPatterns(word: string): string[] {
  const letters = [...word];
  if (letters.length < 4 || letters.length > 15) return [word];
  const join = (...parts: (string | undefined)[]) => parts.join("");
  const patterns = new Set([word]);
  letters.forEach((letter, i) => {
    const before = letters.slice(0, i).join("");
    const after = letters.slice(i + 1).join("");
    patterns.add(join(before, "_", after));
    patterns.add(join(before, after));
    if (i > 0) patterns.add(join(before, "_", letter, after));
    if (i < letters.length - 1) {
      const rest = letters.slice(i + 2).join("");
      patterns.add(join(before, letters[i + 1], letter, rest));
    }
  });
  return [...patterns];
}
