"use client";

import { useRouter } from "next/navigation";
import { AuthLink } from "@/components/auth/auth-link";
import { FormError, FormField } from "@/components/auth/form-field";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { signInSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

export function SignInForm() {
  const router = useRouter();
  const { errors, formError, pending, onSubmit } = useAuthForm(
    signInSchema,
    (values) => authClient.signIn.email(values),
    () => {
      router.push("/");
      router.refresh();
    },
  );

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
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? tr.auth.working : tr.auth.signIn}
      </Button>
      <p className="text-sm">
        <AuthLink href="/sifremi-unuttum">{tr.auth.signInPage.forgot}</AuthLink>
      </p>
    </form>
  );
}
