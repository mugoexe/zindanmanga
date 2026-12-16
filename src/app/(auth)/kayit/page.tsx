import type { Metadata } from "next";
import { GoogleButton } from "@/components/auth/google-button";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { isGoogleEnabled } from "@/lib/auth";
import { env } from "@/lib/env";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.auth.signUp };

export default function SignUpPage() {
  return (
    <SignUpForm siteKey={env.TURNSTILE_SITE_KEY}>
      {isGoogleEnabled && (
        <div className="mb-5">
          <GoogleButton />
        </div>
      )}
    </SignUpForm>
  );
}
