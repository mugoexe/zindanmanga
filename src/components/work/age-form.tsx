"use client";

import { useRouter } from "next/navigation";
import { answerAgeAction } from "@/app/(public)/eser/[slug]/actions";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { birthDateSchema } from "@/lib/validators/reading";
import tr from "@/messages/tr.json";

const t = tr.ageGate;

export function AgeForm({ slug }: { slug: string }) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    birthDateSchema,
    (values) => answerAgeAction(slug, values),
    () => router.refresh(),
  );

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="mt-8 grid w-full max-w-sm gap-5"
    >
      <FormField
        name="birthDate"
        type="date"
        label={t.label}
        hint={t.hint}
        error={errors.birthDate}
        autoComplete="bday"
      />
      <FormError message={formError} />
      <Button type="submit" size="lg" disabled={disabled}>
        {t.submit}
      </Button>
    </form>
  );
}
