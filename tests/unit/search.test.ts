import { describe, expect, it } from "vitest";
import { foldText, searchWords, typoPatterns } from "@/lib/search";
import { explorePath, exploreSchema } from "@/lib/validators/explore";

describe("arama metni", () => {
  it("Türkçe harfleri ve aksanları sadeleştirir", () => {
    expect(foldText("  IŞIĞIN Gölgesi: İç-Çöl! ")).toBe(
      "isigin golgesi ic col",
    );
    expect(foldText("Hâlâ 進撃の巨人")).toBe("hala 進撃の巨人");
  });

  it("LIKE'ın özel karakterlerini eler, kelime sayısını sınırlar", () => {
    expect(searchWords("%_ \\ ' tuz% tuz _")).toEqual(["tuz"]);
    expect(searchWords("%%__")).toEqual([]);
    expect(searchWords("a b c d e f g")).toHaveLength(5);
  });

  it("tek harflik her hatayı yakalar", () => {
    const matches = (typed: string, word: string) =>
      typoPatterns(typed).some((pattern) =>
        new RegExp(pattern.replaceAll("_", ".")).test(word),
      );
    for (const typed of [
      "haritaci",
      "harutaci",
      "hariitaci",
      "hartaci",
      "hairtaci",
      "aritaci",
    ]) {
      expect(matches(typed, "tuz haritacisi")).toBe(true);
    }
    expect(matches("hurutaci", "tuz haritacisi")).toBe(false);
    expect(typoPatterns("tuz")).toEqual(["tuz"]);
    expect(typoPatterns("a".repeat(16))).toHaveLength(1);
  });
});

describe("keşfet adresi", () => {
  it("bozuk değerleri yok sayar", () => {
    expect(
      exploreSchema.parse({
        q: "  ",
        tur: "../x",
        durum: "YOK",
        yas: ["GENERAL", "AGE_18"],
        bolum: "7",
        sirala: "rastgele",
        imlec: "1",
      }),
    ).toEqual({ sirala: "populer" });
  });

  it("boş ve varsayılan değeri adrese yazmaz", () => {
    expect(explorePath(exploreSchema.parse({}))).toBe("/kesfet");
    const query = exploreSchema.parse({
      q: "tuz & deniz",
      bolum: "10",
      sirala: "puan",
    });
    const path = explorePath(query);
    expect(path).toBe("/kesfet?q=tuz+%26+deniz&bolum=10&sirala=puan");
    expect(
      exploreSchema.parse(
        Object.fromEntries(new URL(path, "http://x").searchParams),
      ),
    ).toEqual(query);
  });
});
