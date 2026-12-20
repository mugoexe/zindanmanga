import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { listGenres } from "@/server/works";
import tr from "@/messages/tr.json";

const t = tr.onboarding;

export const metadata: Metadata = { title: t.title, description: t.lead };
export const instant = false;

export default async function OnboardingPage() {
  const genres = await listGenres();
  return (
    <article className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        {t.title}
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-pretty">{t.lead}</p>
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section
          aria-labelledby="okur"
          className="rounded-xl border border-border p-6"
        >
          <h2 id="okur" className="text-2xl font-semibold tracking-tight">
            {t.readerTitle}
          </h2>
          <p className="mt-2 text-pretty text-muted-foreground">
            {t.readerText}
          </p>
          <nav aria-label={t.genresLabel} className="mt-5">
            <ul className="flex flex-wrap gap-2">
              {genres.map((genre) => (
                <li key={genre.slug}>
                  <Link
                    href={`/kesfet?tur=${genre.slug}`}
                    className="inline-flex rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {genre.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ButtonLink href="/kesfet" variant="outline" className="mt-6">
            {t.allGenres}
          </ButtonLink>
        </section>
        <section
          aria-labelledby="yazar"
          className="rounded-xl border border-border p-6"
        >
          <h2 id="yazar" className="text-2xl font-semibold tracking-tight">
            {t.writerTitle}
          </h2>
          <p className="mt-2 text-pretty text-muted-foreground">
            {t.writerText}
          </p>
          <ol className="mt-5 grid list-decimal gap-2 pl-5">
            {t.writerSteps.map((step) => (
              <li key={step} className="text-pretty">
                {step}
              </li>
            ))}
          </ol>
          <ButtonLink href="/studyo" className="mt-6">
            {t.writerCta}
          </ButtonLink>
          <p className="mt-6 text-sm text-pretty text-muted-foreground">
            {t.rulesNote}{" "}
            <Link href="/kurallar" className="underline underline-offset-4">
              {t.rules}
            </Link>
            {" · "}
            <Link href="/telif" className="underline underline-offset-4">
              {t.copyright}
            </Link>
          </p>
        </section>
      </div>
      <p className="mt-10">
        <Link href="/sss" className="underline underline-offset-4">
          {t.faq}
        </Link>
      </p>
    </article>
  );
}
