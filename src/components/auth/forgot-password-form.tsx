"use client";

import { useState } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { emailSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

const t = tr.auth.forgotPage;

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    emailSchema,
    ({ email }) =>
      authClient.requestPasswordReset({ email, redirectTo: "/sifre-sifirla" }),
    ({ email }) => setSentTo(email),
  );

  if (sentTo) {
    return (
      <div role="status">
        <AuthHeading title={t.doneTitle}>
          {t.doneText.replace("{email}", () => sentTo)}
        </AuthHeading>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title={t.title}>{t.lead}</AuthHeading>
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <FormField
          name="email"
          type="email"
          label={tr.auth.email}
          autoComplete="email"
          error={errors.email}
        />
        <FormError message={formError} />
        <Button type="submit" size="lg" disabled={disabled}>
          {pending ? tr.auth.working : t.submit}
        </Button>
      </form>
    </>
  );
}
