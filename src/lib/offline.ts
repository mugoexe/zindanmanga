/** Çevrimdışı okuma: sayfa ve service worker aynı adları kullanır (public/sw.js). */
export const OFFLINE_CACHE = "zindan-cevrimdisi";
export const STATIC_CACHE = "zindan-statik";
export const OFFLINE_INDEX = "zindan-cevrimdisi";
export const OFFLINE_MAX = 50;

export type SavedChapter = {
  path: string;
  title: string;
  work: string;
  savedAt: string;
};

export function readSaved(): SavedChapter[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(OFFLINE_INDEX) ?? "[]",
    );
    return Array.isArray(value) ? (value as SavedChapter[]) : [];
  } catch {
    return [];
  }
}

function writeSaved(items: SavedChapter[]): void {
  localStorage.setItem(OFFLINE_INDEX, JSON.stringify(items));
}

/** Sayfanın kullandığı derleme dosyaları: çevrimdışı açılışta gerekir. */
export function staticAssets(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/(?<=["'(\[,\s])\/_next\/static\/[^"'\s)\\]+/g)].map(
        (m) => m[0],
      ),
    ),
  ];
}

export async function saveChapter(item: Omit<SavedChapter, "savedAt">) {
  const response = await fetch(item.path, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`${response.status}`);
  const html = await response.text();
  const [pages, assets] = await Promise.all([
    caches.open(OFFLINE_CACHE),
    caches.open(STATIC_CACHE),
  ]);
  await pages.put(
    item.path,
    new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
  );
  await Promise.all(
    staticAssets(html).map(async (url) => {
      if (!(await assets.match(url))) await assets.add(url);
    }),
  );
  const others = readSaved().filter(({ path }) => path !== item.path);
  const kept = [{ ...item, savedAt: new Date().toISOString() }, ...others];
  for (const old of kept.slice(OFFLINE_MAX)) await pages.delete(old.path);
  writeSaved(kept.slice(0, OFFLINE_MAX));
}

export async function removeChapter(path: string): Promise<void> {
  await (await caches.open(OFFLINE_CACHE)).delete(path);
  writeSaved(readSaved().filter((item) => item.path !== path));
}

/** Çıkışta çağrılır: kayıtlı bölümler başka bir kişiye kalmasın. */
export async function clearOffline(): Promise<void> {
  localStorage.removeItem(OFFLINE_INDEX);
  if (typeof caches !== "undefined") await caches.delete(OFFLINE_CACHE);
}
