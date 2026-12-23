import { serializeJsonLd } from "@/lib/structured-data";

/** Arama motorları için yapılandırılmış veri. Ham HTML basılmaz. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json">{serializeJsonLd(data)}</script>;
}
