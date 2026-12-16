import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ComingSoon } from "@/components/layout/coming-soon";
import tr from "@/messages/tr.json";
import { getPublicChapter } from "@/server/public-works";

// Okuyucu Faz 2 Blok E'de gelecek, bağlantılar o zamana dek boşa düşmesin.

export const metadata: Metadata = {
  title: tr.workPage.reader,
  robots: { index: false },
};
export const instant = false;

const paramsSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,140}$/),
  bolum: z.uuid(),
});

export default async function ReaderPage({
  params,
}: PageProps<"/oku/[slug]/[bolum]">) {
  const parsed = paramsSchema.safeParse(await params).data;
  if (!parsed) notFound();
  const chapter = await getPublicChapter(parsed.slug, parsed.bolum);
  if (!chapter) notFound();

  const name = tr.work.chapterNumber.replace("{number}", `${chapter.number}`);
  return (
    <ComingSoon
      title={chapter.title ? `${name}: ${chapter.title}` : name}
      description={tr.soon.reader}
      back={{ href: `/eser/${parsed.slug}`, label: chapter.work.title }}
    />
  );
}
