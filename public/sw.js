// Zindan service worker. Çevrimdışı okuma için: sayfalar önce ağdan istenir,
// ağ yoksa kaydedilmiş bölüm, o da yoksa çevrimdışı sayfası gösterilir.
// Önbellek adları src/lib/offline.ts ile aynı.
const VERSION = "1";
const SHELL = `zindan-kabuk-${VERSION}`;
const STATIC = "zindan-statik";
const SAVED = "zindan-cevrimdisi";
const OFFLINE_URL = "/cevrimdisi";

const assets = (html) => [
  ...new Set(
    [...html.matchAll(/(?<=["'(\[,\s])\/_next\/static\/[^"'\s)\\]+/g)].map(
      (m) => m[0],
    ),
  ),
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Çerezsiz: kabuk kimsenin adını ya da menüsünü taşımasın.
      const response = await fetch(OFFLINE_URL, {
        cache: "reload",
        credentials: "omit",
      });
      const html = await response.clone().text();
      await (await caches.open(SHELL)).put(OFFLINE_URL, response);
      await (await caches.open(STATIC)).addAll(assets(html));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("zindan-kabuk-") && key !== SHELL)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Derleme dosyalarının adı içerikten türer: önce önbellek.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC);
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      })(),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const saved = await (await caches.open(SAVED)).match(url.pathname);
          if (saved) return saved;
          return (
            (await (await caches.open(SHELL)).match(OFFLINE_URL)) ??
            Response.error()
          );
        }
      })(),
    );
  }
});
