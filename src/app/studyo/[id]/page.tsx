import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { AuthLink } from "@/components/auth/auth-link";
import { ChapterList, NewChapter } from "@/components/studio/chapter-list";
import { CoverForm } from "@/components/studio/cover-form";
import { DeleteWork } from "@/components/studio/delete-work";
import { StudioStats } from "@/components/studio/studio-stats";
import { EditWorkForm } from "@/components/studio/work-form";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";
import { listOwnChapters } from "@/server/chapters";
import { requireUser } from "@/server/guards";
import { getStudioStats } from "@/server/studio-stats";
import { getOwnWork, listGenres } from "@/server/works";

const t = tr.studio;

export const metadata: Metadata = { title: t.edit };
export const instant = false;

export default async function EditWorkPage({
  params,
  searchParams,
}: PageProps<"/studyo/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const user = await requireUser(`/studyo/${id}`);
  const before = z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .safeParse((await searchParams).once).data;
  const [work, genres, chapters, stats] = await Promise.all([
    getOwnWork(user.id, id),
    listGenres(),
    listOwnChapters(user.id, id, before),
    getStudioStats(user.id, id),
  ]);
  if (!work) notFound();

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12">
      <AuthLink href="/studyo">{t.back}</AuthLink>
      <h1 className="mt-3 text-4xl font-bold tracking-tight wrap-break-word">
        {work.title}
      </h1>
      <Badge
        variant={work.status === "PUBLISHED" ? "default" : "secondary"}
        className="mt-3"
      >
        {tr.work.status[work.status]}
      </Badge>
      {work.hiddenAt && (
        <p
          role="status"
          className="mt-4 rounded-lg bg-destructive/10 p-4 text-destructive"
        >
          <strong>{t.hidden}.</strong> {t.hiddenLead}
        </p>
      )}
      {work.status === "PUBLISHED" && (
        <p className="mt-4">
          <AuthLink href={`/eser/${work.slug}`}>{t.openPage}</AuthLink>
        </p>
      )}
      {work.publishedAt && (
        <div className="mt-6">
          <StudioStats
            chapters={stats.chapters}
            views={stats.views}
            readers={stats.readers}
          />
        </div>
      )}
      <SettingsSection title={tr.chapter.title}>
        <div className="grid gap-6">
          <NewChapter workId={work.id} visual={work.type !== "NOVEL"} />
          {chapters.items.length > 0 ? (
            <ChapterList
              workId={work.id}
              chapters={chapters.items}
              visual={work.type !== "NOVEL"}
            />
          ) : (
            <p>{tr.chapter.empty}</p>
          )}
          {(before || chapters.next) && (
            <div className="flex flex-wrap gap-2">
              {before && (
                <ButtonLink href={`/studyo/${work.id}`} variant="outline">
                  {tr.chapter.newest}
                </ButtonLink>
              )}
              {chapters.next && (
                <ButtonLink
                  href={`/studyo/${work.id}?once=${chapters.next}`}
                  variant="outline"
                >
                  {tr.chapter.older}
                </ButtonLink>
              )}
            </div>
          )}
        </div>
      </SettingsSection>
      <SettingsSection title={t.cover.title}>
        <CoverForm
          workId={work.id}
          title={work.title}
          coverKey={work.coverKey}
        />
      </SettingsSection>
      <SettingsSection title={t.info}>
        <EditWorkForm
          genres={genres}
          work={{
            id: work.id,
            title: work.title,
            genre: work.genreSlug,
            synopsis: work.synopsis,
            tags: work.tags.map(({ tag }) => tag.name),
            ageRating: work.ageRating,
            stage: work.stage,
            warnings: work.warnings,
          }}
        />
      </SettingsSection>
      <SettingsSection title={t.delete.title} lead={t.delete.lead}>
        <DeleteWork id={work.id} title={work.title} />
      </SettingsSection>
    </div>
  );
}
