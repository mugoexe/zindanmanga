import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthLink } from "@/components/auth/auth-link";
import { ChapterEditorLoader } from "@/components/studio/chapter-editor-loader";
import { PageManager } from "@/components/studio/page-manager";
import tr from "@/messages/tr.json";
import { listOwnPages } from "@/server/chapter-pages";
import { getOwnChapter } from "@/server/chapters";
import { requireUser } from "@/server/guards";

export const metadata: Metadata = { title: tr.chapter.edit };
export const instant = false;

const paramsSchema = z.object({ id: z.uuid(), chapterId: z.uuid() });

export default async function ChapterPage({
  params,
}: PageProps<"/studyo/[id]/bolum/[chapterId]">) {
  const ids = paramsSchema.safeParse(await params).data;
  if (!ids) notFound();
  const user = await requireUser(`/studyo/${ids.id}/bolum/${ids.chapterId}`);
  const chapter = await getOwnChapter(user.id, ids.chapterId);
  if (chapter?.workId !== ids.id) notFound();
  // Görsel eserde metin editörü yerine sayfa yöneticisi.
  const pages =
    chapter.work.type === "NOVEL"
      ? null
      : await listOwnPages(user.id, chapter.id);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <AuthLink href={`/studyo/${ids.id}`}>{chapter.work.title}</AuthLink>
      <h1 className="sr-only">{tr.chapter.edit}</h1>
      {pages ? (
        <PageManager
          key={chapter.id}
          initialPages={pages}
          chapter={{
            id: chapter.id,
            workId: chapter.workId,
            number: chapter.number,
            title: chapter.title,
            authorNote: chapter.authorNote ?? "",
            status: chapter.status,
            publishAt: chapter.publishAt,
            unlockAt: chapter.unlockAt,
            unlockPrice: chapter.unlockPrice,
          }}
        />
      ) : (
        <ChapterEditorLoader
          key={chapter.id}
          chapter={{
            id: chapter.id,
            workId: chapter.workId,
            number: chapter.number,
            title: chapter.title,
            authorNote: chapter.authorNote ?? "",
            status: chapter.status,
            publishAt: chapter.publishAt,
            unlockAt: chapter.unlockAt,
            unlockPrice: chapter.unlockPrice,
            wordCount: chapter.wordCount,
            content: chapter.content,
            revision: chapter.revision,
          }}
        />
      )}
    </div>
  );
}
