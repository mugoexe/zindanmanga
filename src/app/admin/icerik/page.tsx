import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import {
  GenreRow,
  NewGenreForm,
  RemovePickButton,
  TagRow,
} from "@/components/admin/admin-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import tr from "@/messages/tr.json";
import {
  listGenresForAdmin,
  listPicks,
  searchTags,
  searchWorksForAdmin,
} from "@/server/admin";
import { requireStaff } from "@/server/guards";

const t = tr.admin.content;

export const metadata: Metadata = { title: tr.admin.tabs.content };
export const instant = false;

const searchSchema = z.object({
  etiket: z.string().trim().max(50).catch(""),
  eser: z.string().trim().max(100).catch(""),
});

function Search({
  name,
  value,
  label,
}: {
  name: string;
  value: string;
  label: string;
}) {
  return (
    <form action="/admin/icerik" role="search" className="mb-4 flex gap-2">
      <Input
        type="search"
        name={name}
        defaultValue={value}
        aria-label={label}
        placeholder={label}
        className="h-10 max-w-md"
      />
      <Button type="submit">{tr.admin.users.searchButton}</Button>
    </form>
  );
}

export default async function ContentPage({
  searchParams,
}: PageProps<"/admin/icerik">) {
  await requireStaff("/admin/icerik");
  const { etiket, eser } = searchSchema.parse(await searchParams);
  const [genres, tags, works, picks] = await Promise.all([
    listGenresForAdmin(),
    searchTags(etiket),
    searchWorksForAdmin(eser),
    listPicks(),
  ]);
  return (
    <>
      <SettingsSection title={t.works}>
        <Search name="eser" value={eser} label={t.workSearch} />
        <ul className="divide-y divide-border">
          {works.map((work) => (
            <li
              key={work.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
            >
              <Link
                href={`/eser/${work.slug}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {work.title}
              </Link>
              <span className="text-sm text-muted-foreground">
                {work.author.name}
              </span>
              <Badge variant="secondary">{tr.work.status[work.status]}</Badge>
              {work.hiddenAt && <Badge variant="destructive">{t.hidden}</Badge>}
              <Link
                href={`/moderasyon/sikayet/work/${work.id}`}
                className="text-sm text-primary underline underline-offset-4"
              >
                {t.case}
              </Link>
            </li>
          ))}
        </ul>
      </SettingsSection>
      <SettingsSection title={t.picks}>
        {picks.length === 0 ? (
          <p className="text-muted-foreground">{t.noPicks}</p>
        ) : (
          <ul className="divide-y divide-border">
            {picks.map((pick) => (
              <li
                key={pick.workId}
                className="flex flex-wrap items-center gap-x-3 py-2"
              >
                <Link
                  href={`/eser/${pick.work.slug}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {pick.work.title}
                </Link>
                {pick.editor && (
                  <span className="text-sm text-muted-foreground">
                    {t.pickedBy.replace("{name}", pick.editor.name)}
                  </span>
                )}
                <RemovePickButton
                  workId={pick.workId}
                  title={pick.work.title}
                />
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
      <SettingsSection title={t.genres}>
        <NewGenreForm />
        <ul className="mt-4 divide-y divide-border">
          {genres.map((genre) => (
            <li key={genre.slug}>
              <GenreRow
                slug={genre.slug}
                name={genre.name}
                count={genre._count.works}
              />
            </li>
          ))}
        </ul>
      </SettingsSection>
      <SettingsSection title={t.tags}>
        <Search name="etiket" value={etiket} label={t.tagSearch} />
        <ul className="divide-y divide-border">
          {tags.map((tag) => (
            <li key={tag.id}>
              <TagRow id={tag.id} name={tag.name} count={tag._count.works} />
            </li>
          ))}
        </ul>
      </SettingsSection>
    </>
  );
}
