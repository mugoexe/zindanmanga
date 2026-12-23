import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { env } from "@/lib/env";
import tr from "@/messages/tr.json";
import { getSitemapData } from "@/server/sitemap";

const STATIC = [
  "/",
  "/kesfet",
  "/magaza",
  "/sss",
  "/kurallar",
  "/telif",
  ...Object.keys(tr.legal.pages).map((slug) => `/yasal/${slug}`),
];

/** Derlemede değil, istekte üretilir: veritabanı derlemede gerekmez. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const data = await getSitemapData();
  const url = (path: string) => new URL(path, env.AUTH_URL).toString();
  return [
    ...STATIC.map((path) => ({ url: url(path) })),
    ...[...data.works, ...data.products, ...data.chapters].map(
      ({ path, at }) => ({ url: url(path), lastModified: at }),
    ),
    ...data.authors.map(({ path }) => ({ url: url(path) })),
  ];
}
