/**
 * Adres parçası üretir: "Işığın Gölgesi" → "isigin-golgesi". Harf veya rakam
 * kalmazsa boş döner, ona ne yazılacağına çağıran karar verir.
 */
export function slugify(text: string, maxLength = 100): string {
  return text
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, maxLength)
    .replace(/^-+|-+$/g, "");
}
