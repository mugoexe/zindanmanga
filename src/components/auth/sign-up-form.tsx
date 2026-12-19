"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { AuthLink } from "@/components/auth/auth-link";
import { FormError, FormField } from "@/components/forms/form-field";
import { Turnstile } from "@/components/auth/turnstile";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { signUpSchema } from "@/lib/validators/auth";
import tr from "@/messages/tr.json";

const t = tr.auth.signUpPage;

export function SignUpForm({
  siteKey,
  children,
}: {
  siteKey: string;
  children?: React.ReactNode;
}) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const { errors, formError, pending, disabled, onSubmit } = useForm(
    signUpSchema,
    async (values) => {
      const result = await authClient.signUp.email(
        { ...values, name: values.username },
        { headers: { "x-captcha-response": token ?? "" } },
      );
      // Jeton tek kullanımlık: başarısız denemeden sonra yenisi gerekir.
      if (result.error) setAttempt((value) => value + 1);
      return result;
    },
    (values) => setSentTo(values.email),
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
      <AuthHeading title={t.title}>
        {t.hasAccount} <AuthLink href="/giris">{tr.auth.signIn}</AuthLink>
      </AuthHeading>
      {children}
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <FormField
          name="username"
          label={tr.auth.username}
          hint={tr.auth.usernameHint}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.username}
        />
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
          hint={tr.auth.passwordHint}
          autoComplete="new-password"
          error={errors.password}
        />
        <Turnstile key={attempt} siteKey={siteKey} onToken={setToken} />
        <p className="text-sm text-pretty text-muted-foreground">
          <Consent />
        </p>
        <FormError message={formError} />
        <Button type="submit" size="lg" disabled={disabled || !token}>
          {pending
            ? tr.auth.working
            : token
              ? tr.auth.signUp
              : t.captchaWaiting}
        </Button>
      </form>
    </>
  );
}

const consentLinks = {
  terms: { href: "/yasal/kullanim-sartlari", label: t.consentTerms },
  rules: { href: "/kurallar", label: t.consentRules },
  notice: { href: "/yasal/aydinlatma", label: t.consentNotice },
} as const;

/** Metindeki {terms} gibi yerlere bağlantı koyar, çeviride sıra değişebilir. */
function Consent() {
  return t.consent.split(/(\{\w+\})/).map((part) => {
    const key = part.slice(1, -1);
    if (!(key in consentLinks)) return part;
    const { href, label } = consentLinks[key as keyof typeof consentLinks];
    return (
      <Link
        key={key}
        href={href}
        target="_blank"
        className="underline underline-offset-4"
      >
        {label}
      </Link>
    );
  });
}
