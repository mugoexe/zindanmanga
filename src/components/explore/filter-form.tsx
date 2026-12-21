"use client";

import { SearchIcon } from "lucide-react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { SelectField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Input } from "@/components/ui/input";
import { AgeRating, WorkStage } from "@/generated/prisma/enums";
import {
  CHAPTER_STEPS,
  explorePath,
  exploreSchema,
  type ExploreQuery,
} from "@/lib/validators/explore";
import tr from "@/messages/tr.json";

const t = tr.explore;

/**
 * Seçimler adrese yazılır, bağlantı paylaşılabilir. Sayfanın kodu yüklenmeden
 * gönderilirse tarayıcı aynı adresi kendisi açar.
 */
export function FilterForm({
  query,
  genres,
  canSeeAdult,
}: {
  query: ExploreQuery;
  genres: { slug: string; name: string }[];
  canSeeAdult: boolean;
}) {
  const router = useRouter();
  const { q, bicim, tur, etiket, durum, yas, bolum, sirala } = query;
  const isFiltered = Boolean(q || tur || etiket || durum || yas || bolum);

  return (
    <Form
      action="/kesfet"
      role="search"
      onSubmit={(event) => {
        // Boş alanlar adreste kalabalık etmesin.
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        router.push(explorePath(exploreSchema.parse(data)));
      }}
    >
      {bicim && <input type="hidden" name="bicim" value={bicim} />}
      {etiket && <input type="hidden" name="etiket" value={etiket} />}
      {sirala !== "populer" && (
        <input type="hidden" name="sirala" value={sirala} />
      )}
      <div className="flex gap-2">
        <Input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={100}
          aria-label={t.search}
          placeholder={t.search}
          autoComplete="off"
          enterKeyHint="search"
          className="h-12 min-w-0 flex-1"
        />
        <Button type="submit" size="lg" aria-label={t.searchButton}>
          <SearchIcon />
          <span className="max-sm:hidden">{t.searchButton}</span>
        </Button>
      </div>
      <fieldset className="mt-5 grid grid-cols-2 items-end gap-x-3 gap-y-4 sm:grid-cols-4">
        <legend className="sr-only">{t.filters}</legend>
        <SelectField name="tur" label={t.genre} defaultValue={tur ?? ""}>
          <option value="">{t.any}</option>
          {genres.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </SelectField>
        <SelectField name="durum" label={t.stage} defaultValue={durum ?? ""}>
          <option value="">{t.any}</option>
          {Object.values(WorkStage).map((value) => (
            <option key={value} value={value}>
              {tr.work.stage[value]}
            </option>
          ))}
        </SelectField>
        <SelectField name="yas" label={t.age} defaultValue={yas ?? ""}>
          <option value="">{t.any}</option>
          {Object.values(AgeRating)
            .filter((value) => canSeeAdult || value !== AgeRating.AGE_18)
            .map((value) => (
              <option key={value} value={value}>
                {tr.work.ageRating[value]}
              </option>
            ))}
        </SelectField>
        <SelectField name="bolum" label={t.chapters} defaultValue={bolum ?? ""}>
          <option value="">{t.any}</option>
          {CHAPTER_STEPS.map((step) => (
            <option key={step} value={step}>
              {t.atLeast.replace("{count}", String(step))}
            </option>
          ))}
        </SelectField>
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" variant="outline">
          {t.apply}
        </Button>
        {isFiltered && (
          <ButtonLink href={explorePath({ bicim, sirala })} variant="ghost">
            {t.clear}
          </ButtonLink>
        )}
      </div>
    </Form>
  );
}
