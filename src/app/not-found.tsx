import { SiteShell } from "@/components/layout/site-shell";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

export default function NotFound() {
  return (
    <SiteShell>
      <title>{`${tr.notFound.title} | ${tr.site.name}`}</title>
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center px-4 py-16 sm:px-6">
        <h1 className="text-5xl leading-none font-bold tracking-tighter sm:text-6xl">
          {tr.notFound.title}
        </h1>
        <p className="mt-5 max-w-lg text-xl text-pretty text-muted-foreground">
          {tr.notFound.text}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/">{tr.errorPage.home}</ButtonLink>
          <ButtonLink href="/kesfet" variant="outline">
            {tr.notFound.explore}
          </ButtonLink>
        </div>
      </section>
    </SiteShell>
  );
}
