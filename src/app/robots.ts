import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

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
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOW }],
    sitemap: new URL("/sitemap.xml", env.AUTH_URL).toString(),
  };
}
