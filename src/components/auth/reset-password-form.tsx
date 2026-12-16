"use client";

import { useState } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { FormError, FormField } from "@/components/auth/form-field";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { authClient } from "@/lib/auth-client";
import { resetPasswordSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

const t = tr.auth.resetPage;

export function ResetPasswordForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const { errors, formError, pending, onSubmit } = useAuthForm(
    resetPasswordSchema,
    ({ password }) =>
      authClient.resetPassword({ newPassword: password, token }),
    () => setDone(true),
  );

  if (done) {
    return (
      <div role="status">
        <AuthHeading title={t.doneTitle}>{t.doneText}</AuthHeading>
        <ButtonLink href="/giris" size="lg">
          {tr.auth.signIn}
        </ButtonLink>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title={t.title}>{t.lead}</AuthHeading>
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <FormField
          name="password"
          type="password"
          label={tr.auth.newPassword}
          hint={tr.auth.passwordHint}
          autoComplete="new-password"
          error={errors.password}
        />
        <FormError message={formError} />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? tr.auth.working : t.submit}
        </Button>
      </form>
    </>
  );
}
