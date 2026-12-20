import type { Metadata } from "next";
import tr from "@/messages/tr.json";

const t = tr.faq;

export const metadata: Metadata = { title: t.title, description: t.lead };

// Arama motorları için soru-cevap verisi. Yalnızca sabit metinden üretilir.
const structuredData = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: t.groups.flatMap((group) =>
    group.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  ),
}).replace(/</g, "\\u003c");

export default function FaqPage() {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-4 text-lg text-pretty">{t.lead}</p>
      {t.groups.map((group) => (
        <section key={group.title} className="mt-10">
          <h2 className="text-2xl font-semibold tracking-tight">
            {group.title}
          </h2>
          <div className="mt-3 divide-y divide-border rounded-xl border border-border">
            {group.items.map((item) => (
              <details key={item.q} className="group px-4 py-3">
                <summary className="cursor-pointer font-medium marker:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {item.q}
                </summary>
                <p className="mt-2 text-pretty text-muted-foreground">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      ))}
      <script type="application/ld+json">{structuredData}</script>
    </article>
  );
}
