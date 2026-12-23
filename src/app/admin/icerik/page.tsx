import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import {
  GenreRow,
  NewGenreForm,
  RemovePickButton,
  RemoveTermButton,
  SettingsForm,
  TagRow,
  TermForm,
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
import { listTerms } from "@/server/content-filter";
import { requireStaff } from "@/server/guards";
import { getSettings } from "@/server/settings";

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
  const [genres, tags, works, picks, terms, settings] = await Promise.all([
    listGenresForAdmin(),
    searchTags(etiket),
    searchWorksForAdmin(eser),
    listPicks(),
    listTerms(),
    getSettings(),
  ]);
  const f = tr.admin.filter;
  return (
    <>
      <SettingsSection title={tr.admin.settings.title}>
        <SettingsForm
          firstChapterReview={settings.firstChapterReview}
          platformFeePercent={settings.platformFeePercent}
        />
      </SettingsSection>
      <SettingsSection title={f.title} lead={f.lead}>
        <TermForm />
        {terms.length === 0 ? (
          <p className="mt-4 text-muted-foreground">{f.empty}</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {terms.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-3 py-2"
              >
                <code className="min-w-32 flex-1 font-mono">{item.term}</code>
                <Badge
                  variant={
                    item.action === "BLOCK" ? "destructive" : "secondary"
                  }
                >
                  {f.actions[item.action]}
                </Badge>
                <RemoveTermButton id={item.id} term={item.term} />
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>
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
