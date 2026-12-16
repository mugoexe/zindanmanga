import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import tr from "@/messages/tr.json";

export function ComingSoon({
  title,
  description,
  back = { href: "/", label: tr.soon.back },
}: {
  title: string;
  description: string;
  back?: { href: string; label: string };
}) {
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center px-4 py-16 sm:px-6">
      <h1 className="text-5xl leading-none font-bold tracking-tighter sm:text-6xl">
        {title}
      </h1>
      <Badge variant="secondary" className="mt-5">
        {tr.common.comingSoon}
      </Badge>
      <p className="mt-5 max-w-lg text-xl text-pretty text-muted-foreground">
        {description}
      </p>
      <ButtonLink href={back.href} variant="outline" className="mt-8">
        {back.label}
      </ButtonLink>
    </section>
  );
}
