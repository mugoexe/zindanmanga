// Bölüm metni HTML değil, aşağıdaki izin listesinden oluşan bir belge ağacıdır.
// İstemciden ne gelirse gelsin cleanDocument yalnızca bu türleri geri verir.

type Mark = { type: "bold" | "italic" };
export type Inline =
  { type: "text"; text: string; marks?: Mark[] } | { type: "hardBreak" };
export type Paragraph = { type: "paragraph"; content?: Inline[] };
export type Block =
  | Paragraph
  | { type: "heading"; attrs: { level: 2 }; content?: Inline[] }
  | { type: "blockquote"; content: Paragraph[] }
  | { type: "horizontalRule" };
export type ChapterDocument = { type: "doc"; content: Block[] };

export const CHAPTER_MAX_CHARS = 200_000;
const MAX_NODES = 20_000;
const MAX_DEPTH = 12;
const MARKS = ["bold", "italic"] as const;

export const emptyDocument = (): ChapterDocument => ({
  type: "doc",
  content: [{ type: "paragraph" }],
});

// Denetim karakterleri (biri veritabanına yazılamaz) ve yazı yönünü çevirenler.
const UNSAFE_TEXT = /[\p{Cc}‪-‮⁦-⁩]/gu;

interface RawNode {
  type: string;
  text: string;
  marks: unknown[];
  content: unknown[];
}

function readNode(value: unknown): RawNode | null {
  if (typeof value !== "object" || value === null) return null;
  const node = value as Record<string, unknown>;
  return {
    type: typeof node.type === "string" ? node.type : "",
    text: typeof node.text === "string" ? node.text : "",
    marks: Array.isArray(node.marks) ? node.marks : [],
    content: Array.isArray(node.content) ? node.content : [],
  };
}

/** İzinli olmayan her şeyi atar. Belge değilse veya çok büyükse null döner. */
export function cleanDocument(input: unknown): ChapterDocument | null {
  const root = readNode(input);
  if (root?.type !== "doc") return null;

  let chars = 0;
  let nodes = 0;
  let tooLarge = false;

  function read(value: unknown, depth: number): RawNode | null {
    nodes += 1;
    if (nodes > MAX_NODES || depth > MAX_DEPTH) tooLarge = true;
    return tooLarge ? null : readNode(value);
  }

  function inline(values: unknown[], depth: number): Inline[] {
    return values.flatMap((value): Inline[] => {
      const node = read(value, depth);
      if (!node) return [];
      if (node.type === "hardBreak") return [{ type: "hardBreak" }];
      // Tanınmayan sarmalayıcının içindeki yazı kaybolmasın.
      if (node.type !== "text") return inline(node.content, depth + 1);

      const text = node.text
        .toWellFormed()
        .replace(/[\t\r\n]/g, " ")
        .replace(UNSAFE_TEXT, "");
      chars += text.length;
      if (chars > CHAPTER_MAX_CHARS) tooLarge = true;
      if (!text) return [];
      const marks = MARKS.filter((type) =>
        node.marks.some((mark) => readNode(mark)?.type === type),
      ).map((type) => ({ type }));
      return [{ type: "text", text, ...(marks.length > 0 && { marks }) }];
    });
  }

  function withContent<T extends Paragraph | Block>(
    block: T,
    values: unknown[],
    depth: number,
  ): T {
    const content = inline(values, depth);
    return content.length > 0 ? { ...block, content } : block;
  }

  function blocks(values: unknown[], depth: number): Block[] {
    return values.flatMap((value): Block[] => {
      const node = read(value, depth);
      if (!node) return [];
      switch (node.type) {
        case "horizontalRule":
          return [{ type: "horizontalRule" }];
        case "paragraph":
          return [withContent({ type: "paragraph" }, node.content, depth + 1)];
        case "heading":
          return [
            withContent(
              { type: "heading", attrs: { level: 2 } },
              node.content,
              depth + 1,
            ),
          ];
        case "blockquote": {
          // Alıntının içinde yalnızca paragraf olur.
          const content = blocks(node.content, depth + 1).flatMap(
            (block): Paragraph[] => {
              if (block.type === "blockquote") return block.content;
              if (block.type === "horizontalRule") return [];
              const { content } = block;
              return [{ type: "paragraph", ...(content && { content }) }];
            },
          );
          return content.length > 0 ? [{ type: "blockquote", content }] : [];
        }
        case "text":
          return [withContent({ type: "paragraph" }, [value], depth + 1)];
        default:
          return blocks(node.content, depth + 1);
      }
    });
  }

  const content = blocks(root.content, 0);
  if (tooLarge) return null;
  return content.length > 0 ? { type: "doc", content } : emptyDocument();
}

function inlineText(content: Inline[] = []): string {
  return content
    .map((node) => (node.type === "text" ? node.text : "\n"))
    .join("");
}

export function documentText({ content }: ChapterDocument): string {
  return content
    .map((block) => {
      if (block.type === "horizontalRule") return "";
      if (block.type !== "blockquote") return inlineText(block.content);
      return block.content.map((item) => inlineText(item.content)).join("\n");
    })
    .join("\n");
}

/** Kesme işareti ve tire kelimeyi bölmez: "Ankara'ya" tek kelimedir. */
export function countWords(text: string): number {
  return (
    text.match(/[\p{L}\p{N}\p{M}]+(?:['’.-][\p{L}\p{N}\p{M}]+)*/gu)?.length ?? 0
  );
}
