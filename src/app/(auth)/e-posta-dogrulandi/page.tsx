import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ButtonLink } from "@/components/ui/button-link";
import { Skeleton } from "@/components/ui/skeleton";
import { signInPath } from "@/lib/next-path";
import tr from "@/messages/tr.json";

const t = tr.auth.verifiedPage;

export const metadata: Metadata = { title: t.title, robots: { index: false } };

async function Result({ searchParams }: PageProps<"/e-posta-dogrulandi">) {
  const { error } = await searchParams;
  return (
    <AuthHeading title={error ? t.invalidTitle : t.doneTitle}>
      {error ? t.invalidText : t.doneText}
    </AuthHeading>
  );
}

export default function EmailVerifiedPage(
  props: PageProps<"/e-posta-dogrulandi">,
) {
  return (
    <>
      <Suspense fallback={<Skeleton className="mb-8 h-24 w-full" />}>
        <Result {...props} />
      </Suspense>
      <ButtonLink
        href={signInPath("/baslangic")}
        size="lg"
        className="self-start"
      >
        {t.next}
      </ButtonLink>
    </>
  );
}
