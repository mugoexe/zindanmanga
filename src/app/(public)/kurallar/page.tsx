import type { Metadata } from "next";
import tr from "@/messages/tr.json";

const t = tr.rules;

export const metadata: Metadata = { title: t.title, description: t.lead };

export default function RulesPage() {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-4 text-lg text-pretty">{t.lead}</p>
      <p className="mt-2 text-sm text-muted-foreground">{t.draft}</p>
      {t.sections.map((section) => (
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
    </article>
  );
}
