import { describe, expect, it } from "vitest";
import {
  CHAPTER_MAX_CHARS,
  cleanDocument,
  countWords,
  documentText,
} from "@/lib/chapter-document";

const text = (value: string, ...marks: string[]) => ({
  type: "text",
  text: value,
  ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
});
const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content });

describe("cleanDocument", () => {
  it("izinli belgeyi değiştirmez", () => {
    const input = doc(
      { type: "heading", attrs: { level: 2 }, content: [text("Ad")] },
      paragraph(text("a", "bold", "italic"), { type: "hardBreak" }),
      { type: "horizontalRule" },
      { type: "blockquote", content: [paragraph(text("b"))] },
      { type: "paragraph" },
    );
    expect(cleanDocument(input)).toEqual(input);
  });

  it("izinsiz tür, öznitelik ve biçimi atar, yazıyı korur", () => {
    const input = doc(
      {
        type: "paragraph",
        attrs: { onclick: "alert(1)", style: "x" },
        content: [
          {
            type: "text",
            text: "<script>alert(1)</script>",
            marks: [
              { type: "link", attrs: { href: "javascript:alert(1)" } },
              { type: "bold", attrs: { class: "x" } },
            ],
          },
        ],
      },
      { type: "image", attrs: { src: "https://kotu.example/x.png" } },
      { type: "iframe", content: [paragraph(text("içerik"))] },
      { type: "heading", attrs: { level: 1 }, content: [text("Ad")] },
    );
    expect(cleanDocument(input)).toEqual(
      doc(
        paragraph(text("<script>alert(1)</script>", "bold")),
        paragraph(text("içerik")),
        { type: "heading", attrs: { level: 2 }, content: [text("Ad")] },
      ),
    );
  });

  it("veritabanına yazılamayan ve yönü çeviren karakterleri temizler", () => {
    const bad = `a${String.fromCharCode(0)}b${String.fromCharCode(0x202e)}c${String.fromCharCode(0xd800)}`;
    const result = cleanDocument(doc(paragraph(text(bad))));
    expect(result && documentText(result)).toBe(
      `abc${String.fromCharCode(0xfffd)}`,
    );
  });

  it("alıntının içini paragrafa indirger", () => {
    const quote = (...content: unknown[]) => ({ type: "blockquote", content });
    expect(
      cleanDocument(
        doc(
          quote(
            { type: "heading", content: [text("a")] },
            quote(paragraph(text("b"))),
            { type: "horizontalRule" },
          ),
        ),
      ),
    ).toEqual(doc(quote(paragraph(text("a")), paragraph(text("b")))));
  });

  it("belge olmayanı, çok uzunu ve çok derini reddeder", () => {
    for (const input of [null, "doc", [], {}, { type: "paragraph" }]) {
      expect(cleanDocument(input)).toBeNull();
    }
    const long = "a".repeat(CHAPTER_MAX_CHARS + 1);
    expect(cleanDocument(doc(paragraph(text(long))))).toBeNull();
    let deep: object = paragraph(text("a"));
    for (let i = 0; i < 5000; i += 1) deep = { type: "x", content: [deep] };
    expect(cleanDocument(doc(deep))).toBeNull();
  });

  it("boş belge tek boş paragraftır", () => {
    expect(cleanDocument(doc())).toEqual(doc({ type: "paragraph" }));
  });
});

describe("countWords", () => {
  it.each([
    ["", 0],
    ["— … !", 0],
    ["Ankara'ya geldi", 2],
    ["Ankara’ya  geldi.\nGitti", 3],
    ["saat 23.40 vapuru", 3],
    ["İlk ışık", 2],
  ])("%j → %i", (value, count) => {
    expect(countWords(value)).toBe(count);
  });

  it("biçim değişen yerde kelimeyi bölmez, satırda böler", () => {
    const result = cleanDocument(
      doc(paragraph(text("ka", "bold"), text("pı")), paragraph(text("açık"))),
    );
    expect(result && countWords(documentText(result))).toBe(2);
  });
});
