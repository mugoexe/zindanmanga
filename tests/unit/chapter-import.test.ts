import { describe, expect, it } from "vitest";
import { isSafeZip } from "@/lib/unzip-guard";
import { readChapterFile } from "@/server/chapter-import";
import { docx, zip } from "../zip";

const paragraph = (text: string, ...marks: string[]) => ({
  type: "paragraph",
  content: [
    {
      type: "text",
      text,
      ...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
    },
  ],
});

describe("metin dosyası", () => {
  it("satırları paragraf, yıldızları sahne ayracı yapar", async () => {
    const file = Buffer.from("﻿İlk satır\r\n\r\n* * *\r\n“Geldi mi?”\n- Evet");
    expect((await readChapterFile("a.TXT", file))?.content).toEqual([
      paragraph("İlk satır"),
      { type: "horizontalRule" },
      paragraph("“Geldi mi?”"),
      paragraph("- Evet"),
    ]);
  });

  it("eski Türkçe kodlamayı ve UTF-16'yı okur", async () => {
    // windows-1254: ş = 0xfe, ı = 0xfd
    const old = Buffer.from([0xfe, 0xfd, 0x6b]);
    expect((await readChapterFile("a.txt", old))?.content).toEqual([
      paragraph("şık"),
    ]);
    const wide = Buffer.from("﻿şık", "utf16le");
    expect((await readChapterFile("a.txt", wide))?.content).toEqual([
      paragraph("şık"),
    ]);
  });
});

describe("Word dosyası", () => {
  it("paragraf, biçim, başlık ve ayracı okur", async () => {
    const run = (text: string, style = "") =>
      `<w:r><w:rPr>${style}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
    const file = docx(
      `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${run("Giriş")}</w:p>
       <w:p>${run("Kalın", "<w:b/>")}${run("eğik", "<w:i/>")}</w:p>
       <w:p/><w:p>${run("***")}</w:p><w:p>${run("Son &lt;b&gt;")}</w:p>`,
    );
    expect((await readChapterFile("a.docx", file))?.content).toEqual([
      { ...paragraph("Giriş"), type: "heading", attrs: { level: 2 } },
      {
        type: "paragraph",
        content: [
          ...paragraph("Kalın", "bold").content,
          ...paragraph("eğik", "italic").content,
        ],
      },
      { type: "horizontalRule" },
      paragraph("Son <b>"),
    ]);
  });

  it("okunamayan, boş ve izinsiz dosyayı reddeder", async () => {
    const valid = docx("<w:p/>");
    for (const [name, file] of [
      ["a.docx", valid],
      ["a.docx", Buffer.from("PK yalan")],
      ["a.docx", zip({ "a.txt": "metin" })],
      ["a.txt", valid],
      ["a.txt", Buffer.from(" \n ")],
      ["a.pdf", Buffer.from("metin")],
    ] as const) {
      expect(await readChapterFile(name, file)).toBeNull();
    }
  });

  it("açılınca çok büyüyen zip'i belleği doldurmadan reddeder", () => {
    const bomb = zip({ "word/document.xml": Buffer.alloc(5_000_000) });
    expect(bomb.length).toBeLessThan(10_000);
    expect(isSafeZip(bomb, 1_000_000)).toBe(false);
    expect(isSafeZip(bomb, 6_000_000)).toBe(true);
    // Başlıktaki boyut yalan söylese de gerçek veri sayılır.
    const lie = Buffer.from(bomb);
    const entry = lie.indexOf(Buffer.from("PK\x01\x02"));
    lie.writeUInt32LE(10, entry + 24);
    expect(isSafeZip(lie, 1_000_000)).toBe(false);
  });
});
