import type { Metadata } from "next";
import { z } from "zod";
import { StudioStats } from "@/components/studio/studio-stats";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { WorkCard, WorkGrid } from "@/components/work/work-grid";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getStudioStats } from "@/server/studio-stats";
import { listOwnWorks } from "@/server/works";

const t = tr.studio;

export const metadata: Metadata = { title: t.title };
export const instant = false;

export default async function StudioPage({
  searchParams,
}: PageProps<"/studyo">) {
  const user = await requireUser("/studyo");
  const cursor = z.uuid().safeParse((await searchParams).imlec).data;
  const [{ items, nextCursor }, stats] = await Promise.all([
    listOwnWorks(user.id, cursor),
    getStudioStats(user.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-bold tracking-tight">{t.works}</h1>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/studyo/kazanc" variant="outline">
            {tr.earnings.link}
          </ButtonLink>
          {user.username && (
            <ButtonLink href="/studyo/yeni">{t.new}</ButtonLink>
          )}
        </div>
      </div>
      {!user.username && (
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <p>{t.needUsername}</p>
          <ButtonLink href="/hesap">{t.chooseUsername}</ButtonLink>
        </div>
      )}
      {items.length === 0 && user.username && (
        <div className="mt-12 max-w-prose">
          <p className="text-xl font-semibold">{t.empty}</p>
          <p className="mt-2 text-pretty text-muted-foreground">
            {t.emptyLead}
          </p>
        </div>
      )}
      {stats.works > 0 && (
        <div className="mt-8">
          <StudioStats {...stats} />
        </div>
      )}
      {items.length > 0 && (
        <div className="mt-10">
          <WorkGrid>
            {items.map(({ id, title, coverKey, status, genre, _count }) => (
              <WorkCard
                key={id}
                href={`/studyo/${id}`}
                title={title}
                coverKey={coverKey}
                genre={genre.name}
                chapterCount={_count.chapters}
              >
                <Badge
                  variant={status === "PUBLISHED" ? "default" : "secondary"}
                  className="mt-2"
                >
                  {tr.work.status[status]}
                </Badge>
              </WorkCard>
            ))}
          </WorkGrid>
        </div>
      )}
      {nextCursor && (
        <ButtonLink
          href={`/studyo?imlec=${nextCursor}`}
          variant="outline"
          className="mt-10"
        >
          {t.more}
        </ButtonLink>
      )}
    </div>
  );
}
