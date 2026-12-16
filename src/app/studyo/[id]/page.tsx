import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { AuthLink } from "@/components/auth/auth-link";
import { CoverForm } from "@/components/studio/cover-form";
import { DeleteWork } from "@/components/studio/delete-work";
import { EditWorkForm } from "@/components/studio/work-form";
import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import { requireUser } from "@/server/guards";
import { getOwnWork, listGenres } from "@/server/works";

const t = tr.studio;

export const metadata: Metadata = { title: t.edit };
export const instant = false;

export default async function EditWorkPage({
  params,
}: PageProps<"/studyo/[id]">) {
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const user = await requireUser(`/studyo/${id}`);
  const [work, genres] = await Promise.all([
    getOwnWork(user.id, id),
    listGenres(),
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
