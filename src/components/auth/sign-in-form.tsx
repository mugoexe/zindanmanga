"use client";

import { useState } from "react";
import { AuthLink } from "@/components/auth/auth-link";
import { TwoFactorStep } from "@/components/auth/two-factor-step";
import { FormError, FormField } from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { nextPathFromLocation } from "@/lib/next-path";
import { signInSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

export function SignInForm() {
  const [needsCode, setNeedsCode] = useState(false);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    signInSchema,
    (values) => authClient.signIn.email(values),
    (_values, { data }) => {
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        setNeedsCode(true);
        return;
      }
      // Tam sayfa geçişi: yönlendirici, girişten önceki "girişe git" yanıtını
      // önbellekten kullanabiliyor.
      location.assign(nextPathFromLocation());
    },
  );

  if (needsCode) return <TwoFactorStep />;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="email"
        type="email"
        label={tr.auth.email}
        autoComplete="email"
        error={errors.email}
      />
      <FormField
        name="password"
        type="password"
        label={tr.auth.password}
        autoComplete="current-password"
        error={errors.password}
      />
      <FormError message={formError} />
      <Button type="submit" size="lg" disabled={disabled}>
        {pending ? tr.auth.working : tr.auth.signIn}
      </Button>
      <p className="text-sm">
        <AuthLink href="/sifremi-unuttum">{tr.auth.signInPage.forgot}</AuthLink>
      </p>
    </form>
  );
}
