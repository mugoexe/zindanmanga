import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { ButtonLink } from "@/components/ui/button-link";
import { Skeleton } from "@/components/ui/skeleton";
import tr from "@/messages/tr.json";

const t = tr.auth.resetPage;

export const metadata: Metadata = {
  title: t.title,
  // Adresteki jeton başka sitelere gitmesin, arama motoruna girmesin.
  referrer: "no-referrer",
  robots: { index: false },
};

async function ResetPassword({ searchParams }: PageProps<"/sifre-sifirla">) {
  const { token } = await searchParams;
  if (typeof token === "string" && token) {
    return <ResetPasswordForm token={token} />;
  }
  return (
    <>
      <AuthHeading title={t.invalidTitle}>{t.invalidText}</AuthHeading>
      <ButtonLink href="/sifremi-unuttum" size="lg" className="self-start">
        {t.requestNew}
      </ButtonLink>
    </>
  );
}

export default function ResetPasswordPage(props: PageProps<"/sifre-sifirla">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <ResetPassword {...props} />
    </Suspense>
  );
}
