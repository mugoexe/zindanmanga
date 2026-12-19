import { describe, expect, it } from "vitest";
import { matchTerms, normalizeTerm } from "@/lib/content-filter";

const block = (term: string) => ({
  term: normalizeTerm(term),
  action: "BLOCK" as const,
});
const review = (term: string) => ({
  term: normalizeTerm(term),
  action: "REVIEW" as const,
});

describe("yasaklı ifade", () => {
  it("Türkçe harf, büyüklük, boşluk, nokta, rakam ve yinelenen harf oyunlarını yakalar", () => {
    const terms = [block("Şerefsiz")];
    for (const text of [
      "sen tam bir ŞEREFSİZsin",
      "s e r e f s i z",
      "ş.e.r.e.f.s.i.z",
      "5erefs1z",
      "şşşerefffsiiiz",
      "s e e r e f s i z",
    ]) {
      expect(matchTerms([text], terms), text).toBe("BLOCK");
    }
    expect(matchTerms(["şeref sözü verdim"], terms)).toBeNull();
  });

  it("kısa ifadeyi yalnızca tam kelime olarak arar", () => {
    const terms = [block("öküz")];
    expect(normalizeTerm("öküz")).toBe("okuz");
    expect(matchTerms(["tam bir öküz"], terms)).toBe("BLOCK");
    const short = [block("pic")];
    expect(matchTerms(["picnik yaptık", "epic"], short)).toBeNull();
    expect(matchTerms(["sen pic"], short)).toBe("BLOCK");
  });

  it("engelleme incelemeden ağır basar, birden çok metne bakar", () => {
    const terms = [review("kumar"), block("dolandırıcı")];
    expect(matchTerms(["kumar sitesi"], terms)).toBe("REVIEW");
    expect(matchTerms(["temiz", "kumar ve dolandırıcı"], terms)).toBe("BLOCK");
    expect(matchTerms([], terms)).toBeNull();
  });
});
