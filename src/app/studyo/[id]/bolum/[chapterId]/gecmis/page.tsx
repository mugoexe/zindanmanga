import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AuthLink } from "@/components/auth/auth-link";
import { RestoreVersion } from "@/components/studio/restore-version";
import { ChapterContent } from "@/components/work/chapter-content";
import { formatDateTime } from "@/lib/format-date";
import tr from "@/messages/tr.json";
import { getOwnChapter, getVersion, listVersions } from "@/server/chapters";
import { requireUser } from "@/server/guards";

const t = tr.chapter.history;

export const metadata: Metadata = { title: t.title };
export const instant = false;

const paramsSchema = z.object({ id: z.uuid(), chapterId: z.uuid() });

export default async function ChapterHistoryPage({
  params,
  searchParams,
}: PageProps<"/studyo/[id]/bolum/[chapterId]/gecmis">) {
  const ids = paramsSchema.safeParse(await params).data;
  if (!ids) notFound();
  const editorPath = `/studyo/${ids.id}/bolum/${ids.chapterId}`;
  const user = await requireUser(`${editorPath}/gecmis`);
  const chapter = await getOwnChapter(user.id, ids.chapterId);
  if (chapter?.workId !== ids.id) notFound();

  const versionId = z.uuid().safeParse((await searchParams).surum).data;
  const [versions, selected] = await Promise.all([
    listVersions(user.id, chapter.id),
    versionId ? getVersion(user.id, chapter.id, versionId) : null,
  ]);
  const name = tr.work.chapterNumber.replace("{number}", `${chapter.number}`);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10">
      <AuthLink href={editorPath}>
        {chapter.title ? `${name}: ${chapter.title}` : name}
      </AuthLink>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-prose text-pretty text-muted-foreground">
        {t.lead}
      </p>
      {versions.length === 0 ? (
        <p className="mt-10 font-semibold">{t.empty}</p>
      ) : (
        <div className="mt-10 grid gap-10 md:grid-cols-[15rem_1fr]">
          <nav aria-label={t.title}>
            <ul className="grid max-h-[70vh] gap-1 overflow-y-auto p-1">
              {versions.map(({ id, createdAt, wordCount }) => (
                <li key={id}>
                  <Link
                    href={`${editorPath}/gecmis?surum=${id}`}
                    scroll={false}
                    aria-current={id === selected?.id ? "true" : undefined}
                    className="block rounded-md px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-accent"
                  >
                    <span className="block font-medium">
                      {formatDateTime(createdAt)}
                    </span>
                    <span className="text-muted-foreground">
                      {tr.work.wordCount.replace(
                        "{count}",
                        wordCount.toLocaleString("tr-TR"),
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {selected ? (
            <section aria-label={formatDateTime(selected.createdAt)}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-5">
                <RestoreVersion
                  chapterId={chapter.id}
                  versionId={selected.id}
                  editorPath={editorPath}
                />
                <p className="text-sm text-muted-foreground">{t.restoreHint}</p>
              </div>
              <ChapterContent
                document={selected.content}
                className="max-w-prose pt-6 text-lg"
              />
            </section>
          ) : (
            <p className="text-muted-foreground">{t.choose}</p>
          )}
        </div>
      )}
    </div>
  );
}
