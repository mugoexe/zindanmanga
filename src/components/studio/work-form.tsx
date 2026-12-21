"use client";

import { useRouter } from "next/navigation";
import { useId, useRef } from "react";
import { toast } from "sonner";
import { createWorkAction, updateWorkAction } from "@/app/studyo/actions";
import {
  CheckboxField,
  FormError,
  FormField,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import {
  AgeRating,
  ContentWarning,
  WorkStage,
  WorkType,
} from "@/generated/prisma/enums";
import { newWorkSchema, workSchema } from "@/lib/validators/work";
import tr from "@/messages/tr.json";

const t = tr.studio;

interface Genre {
  slug: string;
  name: string;
}

interface WorkValues {
  id: string;
  title: string;
  genre: string;
  synopsis: string;
  tags: string[];
  ageRating: AgeRating;
  stage: WorkStage;
  warnings: ContentWarning[];
}

type Errors = Record<string, string | undefined>;

function WorkFields({
  genres,
  work,
  errors,
}: {
  genres: Genre[];
  work?: WorkValues;
  errors: Errors;
}) {
  const warningsHintId = useId();

  return (
    <>
      <FormField
        name="title"
        label={t.form.title}
        defaultValue={work?.title}
        maxLength={120}
        autoComplete="off"
        error={errors.title}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          name="genre"
          label={t.form.genre}
          defaultValue={work?.genre ?? ""}
          error={errors.genre}
        >
          <option value="" disabled>
            {t.form.genrePlaceholder}
          </option>
          {genres.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="ageRating"
          label={t.form.ageRating}
          defaultValue={work?.ageRating ?? ""}
          error={errors.ageRating}
        >
          <option value="" disabled>
            {t.form.ageRatingPlaceholder}
          </option>
          {Object.values(AgeRating).map((value) => (
            <option key={value} value={value}>
              {tr.work.ageRating[value]}
            </option>
          ))}
        </SelectField>
        {work && (
          <SelectField
            name="stage"
            label={t.form.stage}
            defaultValue={work.stage}
          >
            {Object.values(WorkStage).map((value) => (
              <option key={value} value={value}>
                {tr.work.stage[value]}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <TextareaField
        name="synopsis"
        label={t.form.synopsis}
        hint={t.form.synopsisHint}
        defaultValue={work?.synopsis}
        rows={6}
        error={errors.synopsis}
      />
      <FormField
        name="tags"
        label={t.form.tags}
        hint={t.form.tagsHint}
        defaultValue={work?.tags.join(", ")}
        autoComplete="off"
        error={errors.tags}
      />
      <fieldset aria-describedby={warningsHintId}>
        <legend className="text-sm font-medium">{t.form.warnings}</legend>
        <p id={warningsHintId} className="mt-1 text-sm text-muted-foreground">
          {t.form.warningsHint}
        </p>
        <div className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2">
          {Object.values(ContentWarning).map((value) => (
            <CheckboxField
              key={value}
              name="warnings"
              value={value}
              defaultChecked={work?.warnings.includes(value)}
              label={tr.work.warning[value]}
            />
          ))}
        </div>
      </fieldset>
    </>
  );
}

export function NewWorkForm({ genres }: { genres: Genre[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    newWorkSchema,
    (values) =>
      // Sunucu aynı şemayla ham metni yeniden doğrular.
      createWorkAction({ ...values, tags: values.tags.join(",") }),
    (_values, { workId }) => {
      toast.success(t.created);
      // Sayfa gizli olarak bellekte kalır, dönünce eski metinler görünmesin.
      form.current?.reset();
      router.push(`/studyo/${workId}`);
    },
  );

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          name="type"
          label={t.form.type}
          hint={t.form.typeHint}
          defaultValue=""
          error={errors.type}
        >
          <option value="" disabled>
            {t.form.typePlaceholder}
          </option>
          {Object.values(WorkType).map((value) => (
            <option key={value} value={value}>
              {tr.work.type[value]}
            </option>
          ))}
        </SelectField>
      </div>
      <WorkFields genres={genres} errors={errors} />
      <div className="border-t border-border pt-5">
        <CheckboxField
          name="original"
          label={t.form.original}
          error={errors.original}
        />
      </div>
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.create}
      </Button>
    </form>
  );
}

export function EditWorkForm({
  genres,
  work,
}: {
  genres: Genre[];
  work: WorkValues;
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    workSchema,
    (values) =>
      updateWorkAction(work.id, { ...values, tags: values.tags.join(",") }),
    () => toast.success(t.saved),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <WorkFields genres={genres} work={work} errors={errors} />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.save}
      </Button>
    </form>
  );
}
