import { AgeForm } from "@/components/work/age-form";
import { ButtonLink } from "@/components/ui/button-link";
import { signInPath } from "@/lib/next-path";
import tr from "@/messages/tr.json";
import type { AgeGateStep } from "@/server/reading";

const t = tr.ageGate;

/** Eserin adı bile yazılmaz: kapıyı geçmeyen yalnızca yaş sınırını öğrenir. */
export function AgeGate({ step, slug }: { step: AgeGateStep; slug: string }) {
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-4 max-w-prose text-lg text-pretty text-muted-foreground">
        {step === "rejected" ? t.rejected : t.lead}{" "}
        {step === "signIn" && t.signIn}
      </p>
      {step === "ask" && <AgeForm slug={slug} />}
      <div className="mt-8 flex flex-wrap gap-3">
        {step === "signIn" && (
          <ButtonLink href={signInPath(`/eser/${slug}`)}>
            {t.signInButton}
          </ButtonLink>
        )}
        <ButtonLink href="/" variant="outline">
          {t.back}
        </ButtonLink>
      </div>
    </section>
  );
}
