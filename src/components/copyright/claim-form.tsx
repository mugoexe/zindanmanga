"use client";

import { useState } from "react";
import { submitClaimAction } from "@/app/(public)/telif/actions";
import {
  CheckboxField,
  FormError,
  FormField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { claimSchema } from "@/lib/validators/copyright";
import tr from "@/messages/tr.json";

const t = tr.copyright;

export function ClaimForm({ url }: { url: string }) {
  const [claimId, setClaimId] = useState<string | null>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    claimSchema,
    submitClaimAction,
    (_values, result) => setClaimId(result.claimId ?? null),
  );
  if (claimId) {
    return (
      <div
        role="status"
        className="rounded-lg bg-card p-6 text-card-foreground"
      >
        <p className="text-xl font-semibold">{t.sent}</p>
        <p className="mt-2 text-pretty">
          {t.sentLead.replace("{id}", claimId.slice(0, 8))}
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="url"
        label={t.url}
        hint={t.urlHint}
        defaultValue={url}
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.url}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          name="name"
          label={t.name}
          autoComplete="name"
          error={errors.name}
        />
        <FormField
          name="email"
          type="email"
          label={t.email}
          hint={t.emailHint}
          autoComplete="email"
          error={errors.email}
        />
      </div>
      <TextareaField
        name="original"
        label={t.original}
        hint={t.originalHint}
        rows={2}
        error={errors.original}
      />
      <TextareaField
        name="evidence"
        label={t.evidence}
        hint={t.evidenceHint}
        rows={6}
        error={errors.evidence}
      />
      <CheckboxField
        name="statement"
        label={t.statement}
        error={errors.statement}
      />
      <FormError message={formError} />
      <Button
        type="submit"
        size="lg"
        disabled={disabled}
        className="justify-self-start"
      >
        {pending ? tr.auth.working : t.send}
      </Button>
    </form>
  );
}
