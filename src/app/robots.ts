import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { isStagingUrl } from "@/lib/site-env";

/** Kişisel, yönetim ve işlem sayfaları taranmaz; süzgeçli keşfet de. */
const DISALLOW = [
  "/admin",
  "/hesap",
  "/studyo",
  "/moderasyon",
  "/api/",
  "/sepet",
  "/odeme",
  "/giris",
  "/kayit",
  "/sifremi-unuttum",
  "/sifre-sifirla",
  "/cevrimdisi",
  "/bildirim-kapat",
  "/kutuphane",
  "/bildirimler",
  "/kesfet?",
];

export default function robots(): MetadataRoute.Robots {
  if (isStagingUrl(env.AUTH_URL)) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOW }],
    sitemap: new URL("/sitemap.xml", env.AUTH_URL).toString(),
  };
}
