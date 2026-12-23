import type { MetadataRoute } from "next";
import tr from "@/messages/tr.json";

/** Web uygulaması manifestosu: ana ekrana eklenebilir. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: tr.site.name,
    short_name: tr.site.name,
    description: tr.site.description,
    lang: "tr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0e1120",
    theme_color: "#0e1120",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      {
        src: "/pwa-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
