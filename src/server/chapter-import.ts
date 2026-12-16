import mammoth from "mammoth";
import {
  cleanDocument,
  countWords,
  documentText,
  type Block,
  type ChapterDocument,
  type Inline,
} from "@/lib/chapter-document";
import { isSafeZip } from "@/lib/unzip-guard";

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
const UNZIPPED_MAX_BYTES = 60 * 1024 * 1024;

const SCENE_BREAK = /^\s*(?:[*#~_•⁂-]\s*){1,}$/u;

function toBlock(content: Inline[], type: "paragraph" | "heading"): Block {
  return type === "heading"
    ? { type, attrs: { level: 2 }, content }
    : { type, content };
}

/** "***" gibi satırlar sahne ayracı olur. Tek tire olan satır metin sayılır. */
function isSceneBreak(text: string): boolean {
  return SCENE_BREAK.test(text) && text.trim() !== "-";
}

function decodeText(bytes: Uint8Array): string {
  const [first, second] = bytes;
  if (first === 0xff && second === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Eski Windows programlarının Türkçe kodlaması.
    return new TextDecoder("windows-1254").decode(bytes);
  }
}

function fromText(bytes: Uint8Array): Block[] {
  return decodeText(bytes)
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim())
    .map((line) =>
      isSceneBreak(line)
        ? { type: "horizontalRule" }
        : toBlock([{ type: "text", text: line.trim() }], "paragraph"),
    );
}

interface WordNode {
  type?: unknown;
  value?: unknown;
  children?: unknown;
  isBold?: unknown;
  isItalic?: unknown;
  styleId?: unknown;
  styleName?: unknown;
}

const childrenOf = ({ children }: WordNode): WordNode[] =>
  Array.isArray(children) ? (children as WordNode[]) : [];

function wordInline(node: WordNode, bold = false, italic = false): Inline[] {
  if (node.type === "text") {
    const marks = [
      ...(bold ? [{ type: "bold" as const }] : []),
      ...(italic ? [{ type: "italic" as const }] : []),
    ];
    return [{ type: "text", text: String(node.value ?? ""), marks }];
  }
  if (node.type === "tab") return [{ type: "text", text: " " }];
  if (node.type === "break") return [{ type: "hardBreak" }];
  return childrenOf(node).flatMap((child) =>
    wordInline(
      child,
      bold || node.isBold === true,
      italic || node.isItalic === true,
    ),
  );
}

function wordBlocks(node: WordNode): Block[] {
  // Tablo hücreleri de düz paragraf olur.
  if (node.type !== "paragraph") return childrenOf(node).flatMap(wordBlocks);

  const content = wordInline(node);
  const text = content
    .map((item) => (item.type === "text" ? item.text : ""))
    .join("");
  if (!text.trim()) return [];
  if (isSceneBreak(text)) return [{ type: "horizontalRule" }];

  const style = `${String(node.styleId ?? "")} ${String(node.styleName ?? "")}`;
  if (/quote|alıntı/i.test(style)) {
    return [{ type: "blockquote", content: [{ type: "paragraph", content }] }];
  }
  const isHeading = /heading|başlık|balk|title/i.test(style);
  return [toBlock(content, isHeading ? "heading" : "paragraph")];
}

async function fromWord(bytes: Buffer): Promise<Block[] | null> {
  if (!isSafeZip(bytes, UNZIPPED_MAX_BYTES)) return null;
  let blocks: Block[] = [];
  await mammoth.convertToHtml(
    { buffer: bytes },
    {
      // HTML hiç kullanılmaz: belge ağacı alınır, geriye boş belge verilir.
      transformDocument: (document: WordNode) => {
        blocks = wordBlocks(document);
        return { ...document, children: [] };
      },
    },
  );
  return blocks;
}

/** .txt veya .docx dosyasını bölüm metnine çevirir. Okunamıyorsa null döner. */
export async function readChapterFile(
  name: string,
  bytes: Buffer,
): Promise<ChapterDocument | null> {
  let blocks: Block[] | null = null;
  try {
    if (/\.docx$/i.test(name)) blocks = await fromWord(bytes);
    // İçinde boş karakter olan dosya metin değildir (UTF-16 dışında).
    else if (/\.txt$/i.test(name)) {
      const isBinary = bytes.includes(0) && bytes[0] !== 0xff;
      blocks = isBinary ? null : fromText(bytes);
    }
  } catch {
    return null;
  }
  const document = blocks && cleanDocument({ type: "doc", content: blocks });
  return document && countWords(documentText(document)) > 0 ? document : null;
}
