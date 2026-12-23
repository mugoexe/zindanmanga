import { describe, expect, it } from "vitest";
import {
  chapterJsonLd,
  productJsonLd,
  serializeJsonLd,
  workJsonLd,
} from "@/lib/structured-data";

const base = "https://zindan.example";
const work = {
  slug: "sakli-fener",
  title: "Saklı Fener",
  synopsis: "Bir fener.",
  type: "NOVEL" as const,
  coverKey: null,
  genre: { name: "Fantastik" },
  author: { name: "Ada", username: "ada" },
  chapterCount: 3,
};

describe("yapılandırılmış veri", () => {
  it("eser ve bölüm türü biçime göre seçilir", () => {
    expect(workJsonLd(base, work)).toMatchObject({
      "@type": "Book",
      url: "https://zindan.example/eser/sakli-fener",
      author: { name: "Ada", url: "https://zindan.example/yazar/ada" },
      numberOfEpisodes: 3,
    });
    expect(workJsonLd(base, { ...work, type: "WEBTOON" })["@type"]).toBe(
      "ComicSeries",
    );
    expect(
      chapterJsonLd(base, { id: "c1", number: 2, title: null }, work, false),
    ).toMatchObject({
      "@type": "Chapter",
      name: "2",
      isAccessibleForFree: false,
      isPartOf: { "@id": "https://zindan.example/eser/sakli-fener" },
    });
  });

  it("ürün fiyatı lira, stok durumu varyantlardan", () => {
    const data = productJsonLd(base, {
      slug: "kupa",
      name: "Kupa",
      description: "Seramik.",
      images: [{ key: "a.webp" }],
      variants: [
        { priceKurus: 15000, stock: 0 },
        { priceKurus: 25050, stock: 2 },
      ],
    });
    expect(data.offers).toMatchObject({
      priceCurrency: "TRY",
      lowPrice: 150,
      highPrice: 250.5,
      availability: "https://schema.org/InStock",
    });
  });

  it("kullanıcı metni betik etiketinden taşamaz", () => {
    const text = serializeJsonLd({
      name: "</script><script>alert(1)</script>",
      note: `a${String.fromCharCode(0x2028)}b`,
    });
    expect(text).not.toContain("</script");
    expect(text).not.toContain(String.fromCharCode(0x2028));
    expect(JSON.parse(text)).toEqual({
      name: "</script><script>alert(1)</script>",
      note: `a${String.fromCharCode(0x2028)}b`,
    });
  });
});
