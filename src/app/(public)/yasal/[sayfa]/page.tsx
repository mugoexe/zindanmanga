import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import tr from "@/messages/tr.json";

const t = tr.legal;
type Slug = keyof typeof t.pages;
const slugs = Object.keys(t.pages) as Slug[];
const isSlug = (value: string): value is Slug =>
  (slugs as string[]).includes(value);

// Metinler sabit, adres listede yoksa 404.
export const instant = false;

export function generateStaticParams() {
  return slugs.map((sayfa) => ({ sayfa }));
}

export async function generateMetadata({
  params,
}: PageProps<"/yasal/[sayfa]">): Promise<Metadata> {
  const { sayfa } = await params;
  if (!isSlug(sayfa)) return {};
  return { title: t.pages[sayfa].title, description: t.pages[sayfa].lead };
}

export default async function LegalPage({
  params,
}: PageProps<"/yasal/[sayfa]">) {
  const { sayfa } = await params;
  if (!isSlug(sayfa)) notFound();
  const page = t.pages[sayfa];
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-balance">
        {page.title}
      </h1>
      <p className="mt-4 text-lg text-pretty">{page.lead}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        {t.updated}. {t.draft}
      </p>
      {page.sections.map((section) => (
        <section key={section.title} className="mt-10">
          <h2 className="text-2xl font-semibold tracking-tight">
            {section.title}
          </h2>
          <ul className="mt-3 grid list-disc gap-2 pl-5">
            {section.items.map((item) => (
              <li key={item} className="text-pretty">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-10 text-sm text-muted-foreground">{t.contact}</p>
      <nav aria-label={t.nav} className="mt-6 border-t border-border pt-6">
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {slugs
            .filter((slug) => slug !== sayfa)
            .map((slug) => (
              <li key={slug}>
                <Link
                  href={`/yasal/${slug}`}
                  className="underline underline-offset-4"
                >
                  {t.pages[slug].title}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
    </article>
  );
}
