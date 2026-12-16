import type {
  Block,
  ChapterDocument,
  Inline,
  Paragraph,
} from "@/lib/chapter-document";
import { cn } from "cn";

function InlineText({ content = [] }: { content?: Inline[] }) {
  return content.map((node, index) => {
    if (node.type === "hardBreak") return <br key={index} />;
    const has = (type: string) =>
      node.marks?.some((mark) => mark.type === type);
    let text: React.ReactNode = node.text;
    if (has("italic")) text = <em>{text}</em>;
    if (has("bold")) text = <strong>{text}</strong>;
    return <span key={index}>{text}</span>;
  });
}

function TextBlock({ block }: { block: Block | Paragraph }) {
  switch (block.type) {
    case "horizontalRule":
      return <hr />;
    case "heading":
      return (
        <h2>
          <InlineText content={block.content} />
        </h2>
      );
    case "blockquote":
      return (
        <blockquote>
          {block.content.map((item, index) => (
            <TextBlock key={index} block={item} />
          ))}
        </blockquote>
      );
    case "paragraph":
      return (
        <p>{block.content ? <InlineText content={block.content} /> : <br />}</p>
      );
  }
}

/**
 * Bölüm metnini gösterir. Belge ağacı tek tek React öğesine çevrilir, hiçbir
 * yerde ham HTML basılmaz.
 */
export function ChapterContent({
  document,
  className,
}: {
  document: ChapterDocument;
  className?: string;
}) {
  return (
    <div className={cn("chapter-text", className)}>
      {document.content.map((block, index) => (
        <TextBlock key={index} block={block} />
      ))}
    </div>
  );
}
