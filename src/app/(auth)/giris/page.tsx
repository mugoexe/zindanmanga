import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { AuthLink } from "@/components/auth/auth-link";
import { FormError } from "@/components/forms/form-field";
import { ConsentText } from "@/components/auth/consent-text";
import { GoogleButton } from "@/components/auth/google-button";
import { SignInForm } from "@/components/auth/sign-in-form";
import { isGoogleEnabled } from "@/lib/auth";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.auth.signIn };

// Google'dan hatayla dönülürse adreste `error` olur.
async function GoogleError({ searchParams }: PageProps<"/giris">) {
  const { error } = await searchParams;
  return error ? <FormError message={tr.auth.errors.google} /> : null;
}

export default function SignInPage(props: PageProps<"/giris">) {
  return (
    <>
      <AuthHeading title={tr.auth.signInPage.title}>
        {tr.auth.signInPage.noAccount}{" "}
        <AuthLink href="/kayit">{tr.auth.signUp}</AuthLink>
      </AuthHeading>
      {isGoogleEnabled && (
        <div className="mb-5 grid gap-4">
          <Suspense>
            <GoogleError {...props} />
          </Suspense>
          <GoogleButton />
          <p className="text-xs text-pretty text-muted-foreground">
            <ConsentText text={tr.auth.signInPage.googleConsent} />
          </p>
        </div>
      )}
      <SignInForm />
    </>
  );
}
