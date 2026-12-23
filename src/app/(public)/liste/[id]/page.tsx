import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { RemoveFromList } from "@/components/lists/list-buttons";
import { ReportControl } from "@/components/moderation/report-control";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCard, WorkGrid } from "@/components/work/work-grid";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { getList } from "@/server/reading-lists";

const t = tr.lists;

type Props = PageProps<"/liste/[id]">;

// Kimin baktığına göre değişir (sahip gizli listeyi de görür, +18 süzülür).
export const instant = false;

async function load({ params, searchParams }: Props) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const cursor = z.uuid().safeParse((await searchParams).imlec).data;
  const viewer = await getCurrentUser();
  const list = await getList(id, viewer, cursor);
  return list ? { list, viewer } : notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { list } = await load(props);
  return {
    title: list.title,
    description: list.description?.slice(0, 160),
    alternates: { canonical: `/liste/${list.id}` },
    // Gizli ya da kaldırılmış liste yalnızca sahibine açılır, dizine girmez.
    ...((!list.isPublic || list.hiddenAt) && {
      robots: { index: false, follow: false },
    }),
  };
}

export default async function ReadingListPage(props: Props) {
  const { list, viewer } = await load(props);
  const isOwner = viewer?.id === list.ownerId;

  return (
    <article className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <header className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-4xl leading-tight font-bold tracking-tight break-words">
            {list.title}
          </h1>
          {list.owner.username && (
            <p className="mt-2 text-muted-foreground">
              <Link
                href={`/yazar/${list.owner.username}`}
                className="underline underline-offset-4"
              >
                {t.by.replace("{name}", () => list.owner.name)}
              </Link>
            </p>
          )}
          {list.description && (
            <p className="mt-4 max-w-prose text-lg break-words whitespace-pre-line">
              {list.description}
            </p>
          )}
          {isOwner && list.hiddenAt && (
            <p className="mt-4 text-sm text-destructive">{t.removedNote}</p>
          )}
          {isOwner && !list.isPublic && !list.hiddenAt && (
            <p className="mt-4 text-sm text-muted-foreground">
              {t.privateNote}
            </p>
          )}
        </div>
        {isOwner ? (
          <ButtonLink href="/hesap/listeler" variant="outline">
            {t.manage}
          </ButtonLink>
        ) : (
          <ReportControl
            target={{ type: "LIST", id: list.id }}
            ownerId={list.ownerId}
            path={`/liste/${list.id}`}
          />
        )}
      </header>

      {list.items.length === 0 ? (
        <div className="mt-12">
          <p className="font-medium">{t.emptyList}</p>
          {isOwner && (
            <p className="mt-1 text-muted-foreground">{t.emptyListLead}</p>
          )}
        </div>
      ) : (
        <section className="mt-12">
          <WorkGrid>
            {list.items.map(
              ({ id, slug, title, coverKey, genre, chapterCount }) => (
                <WorkCard
                  key={id}
                  href={`/eser/${slug}`}
                  title={title}
                  coverKey={coverKey}
                  genre={genre.name}
                  chapterCount={chapterCount}
                >
                  {isOwner && (
                    <RemoveFromList
                      listId={list.id}
                      workId={id}
                      title={title}
                    />
                  )}
                </WorkCard>
              ),
            )}
          </WorkGrid>
          {list.nextCursor && (
            <ButtonLink
              href={`/liste/${list.id}?imlec=${list.nextCursor}`}
              variant="outline"
              className="mt-10"
            >
              {t.more}
            </ButtonLink>
          )}
        </section>
      )}
    </article>
  );
}
