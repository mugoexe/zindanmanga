import { z } from "@/lib/zod";

// Giriş yapmamış okurun kaldığı yer. Yalnızca kendi tarayıcısında durur.

const KEY = "zindan-kalinan-yer";
const MAX_WORKS = 100;

const chapterSchema = z.object({ id: z.uuid(), number: z.int() });
const entrySchema = z.object({
  chapter: chapterSchema,
  next: chapterSchema.nullable(),
  position: z.int().min(0).max(1000),
  savedAt: z.int(),
});
const storeSchema = z.record(z.string(), entrySchema);

export type GuestProgress = z.output<typeof entrySchema>;

/** Depo kapalıysa (gizli pencere, izin yok) boş döner. */
export function readGuestStore(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function parseStore(raw: string | null): Record<string, GuestProgress> {
  try {
    return storeSchema.safeParse(JSON.parse(raw ?? "{}")).data ?? {};
  } catch {
    return {};
  }
}

export function findGuestProgress(
  raw: string | null,
  slug: string,
): GuestProgress | undefined {
  return parseStore(raw)[slug];
}

export function saveGuestProgress(
  slug: string,
  progress: Omit<GuestProgress, "savedAt">,
): void {
  const store = parseStore(readGuestStore());
  store[slug] = { ...progress, savedAt: Date.now() };
  const latest = Object.entries(store)
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MAX_WORKS);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(latest)));
  } catch {
    // Yer kaydedilemese de okuma sürer.
  }
}

/** Hesaba taşınacak kayıtlar, sunucunun beklediği biçimde. */
export function listGuestPlaces(raw: string | null) {
  return Object.values(parseStore(raw)).map(
    ({ chapter, position, savedAt }) => ({
      chapterId: chapter.id,
      position,
      savedAt,
    }),
  );
}

/** Taşınırken yeni kayıt geldiyse silinmez, sonraki sefere kalır. */
export function clearGuestStore(raw: string): void {
  try {
    if (localStorage.getItem(KEY) === raw) localStorage.removeItem(KEY);
  } catch {
    // Depoya ulaşılamıyorsa silinecek bir şey de yoktur.
  }
}
