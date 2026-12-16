import { Tower } from "@/components/brand/tower";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

export default function HomePage() {
  return (
    <section className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr]">
      <div>
        <h1 className="text-5xl leading-none font-bold tracking-tighter text-balance sm:text-6xl lg:text-7xl">
          {tr.home.title}
        </h1>
        <p className="mt-6 max-w-lg text-xl text-pretty text-muted-foreground">
          {tr.home.lead}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/kesfet" size="lg">
            {tr.home.explore}
          </ButtonLink>
          <ButtonLink href="/studyo" size="lg" variant="outline">
            {tr.home.write}
          </ButtonLink>
        </div>
      </div>
      <Tower className="mx-auto max-h-[32rem] w-full" />
    </section>
  );
}
