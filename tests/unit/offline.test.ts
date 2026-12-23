import { describe, expect, it } from "vitest";
import { staticAssets } from "@/lib/offline";

describe("çevrimdışı kayıt", () => {
  it("sayfanın derleme dosyalarını bir kez ve yalnızca kendi sitesinden alır", () => {
    const html = `
      <link rel="stylesheet" href="/_next/static/css/a1.css"/>
      <script src="/_next/static/chunks/b2.js" async></script>
      <script>self.__next_f.push(["/_next/static/chunks/c3.js"])</script>
      <script src="/_next/static/chunks/b2.js"></script>
      <img src="https://cdn.example.com/_next/static/x.png"/>
      <a href="/oku/eser/1">Bölüm</a>`;
    expect(staticAssets(html)).toEqual([
      "/_next/static/css/a1.css",
      "/_next/static/chunks/b2.js",
      "/_next/static/chunks/c3.js",
    ]);
  });
});
