import {
  CHAPTER_MAX_BYTES,
  CHAPTER_MAX_PAGES,
  PAGE_MAX_BYTES,
  type PageType,
} from "@/lib/page-limits";

// ZIP arşivi tarayıcıda açılır, sayfalar sonra tek tek normal yükleme
// hattından geçer (imzalı adres, boyut ve kota denetimi, worker, virüs
// taraması). Sunucu arşivi hiç görmez: zip bombası ve yol geçişi ona ulaşmaz.
// Buradaki sınırlar yazarın tarayıcısını ve emeğini korur.

const MB = 1024 * 1024;

export type ZipLimits = {
  /** Arşivin kendi boyutu. */
  archiveBytes: number;
  /** Merkez dizindeki kayıt sayısı; klasörler ve atlanan dosyalar dahil. */
  entries: number;
  pages: number;
  pageBytes: number;
  /** Açılmış görsellerin toplamı. */
  totalBytes: number;
};

export const ZIP_LIMITS: ZipLimits = {
  archiveBytes: CHAPTER_MAX_BYTES + 20 * MB,
  entries: 1000,
  pages: CHAPTER_MAX_PAGES,
  pageBytes: PAGE_MAX_BYTES,
  totalBytes: CHAPTER_MAX_BYTES,
};

/** Arşivin tümünü geçersiz kılan durumlar. */
export type ZipErrorCode =
  | "NOT_ZIP"
  | "ZIP_TOO_LARGE"
  | "ZIP_UNSUPPORTED"
  | "ZIP_TOO_MANY_ENTRIES"
  | "TOO_MANY_PAGES"
  | "CHAPTER_TOO_LARGE"
  | "ZIP_EMPTY";

export class ZipError extends Error {
  constructor(readonly code: ZipErrorCode) {
    super(code);
  }
}

/** Arşivde olup alınmayan dosyanın nedeni. */
export type SkipReason =
  "UNSAFE_PATH" | "NOT_IMAGE" | "FILE_TOO_LARGE" | "UNSUPPORTED";

export type ZipImport = {
  files: File[];
  skipped: { name: string; reason: SkipReason }[];
};

const collator = new Intl.Collator("tr", {
  numeric: true,
  sensitivity: "base",
});

/** Doğal sıra: 2.png, 10.png'den önce; klasör yolu da sıraya girer. */
export const naturalCompare = (a: string, b: string) => collator.compare(a, b);

const TYPES: Record<string, PageType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function pageTypeOf(name: string): PageType | undefined {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return name.includes(".") ? TYPES[extension] : undefined;
}

/** Arşiv yazılımlarının eklediği, yazara bildirmeye değmeyen dosyalar. */
export function isJunk(name: string): boolean {
  const segments = name.split("/");
  const base = segments.at(-1) ?? "";
  return (
    name.endsWith("/") ||
    segments.includes("__MACOSX") ||
    base.startsWith(".") ||
    base.toLowerCase() === "thumbs.db" ||
    base.toLowerCase() === "desktop.ini"
  );
}

/**
 * Arşiv dışına çıkmaya çalışan ad: mutlak yol, sürücü harfi, ".." ya da
 * denetim karakteri. Dosya diske yazılmaz ama böyle arşiv güvenilmez sayılır.
 */
export function isSafePath(name: string): boolean {
  if (name.length === 0 || /[\u0000-\u001f]/.test(name)) return false;
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return false;
  return !name.split("/").includes("..");
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const EOCD_SIZE = 22;
const MAX_COMMENT = 0xffff;

type Entry = {
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  localOffset: number;
};

async function bytes(blob: Blob, start: number, end: number) {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

async function readEntries(zip: Blob, limits: ZipLimits): Promise<Entry[]> {
  const tailStart = Math.max(0, zip.size - EOCD_SIZE - MAX_COMMENT);
  const tail = await bytes(zip, tailStart, zip.size);
  let at = -1;
  for (let index = tail.byteLength - EOCD_SIZE; index >= 0; index--) {
    if (tail.getUint32(index, true) === EOCD) {
      at = index;
      break;
    }
  }
  if (at === -1) throw new ZipError("NOT_ZIP");

  const disk = tail.getUint16(at + 4, true);
  const startDisk = tail.getUint16(at + 6, true);
  const count = tail.getUint16(at + 10, true);
  const size = tail.getUint32(at + 12, true);
  const offset = tail.getUint32(at + 16, true);
  // Çok parçalı ya da ZIP64 arşiv desteklenmez; sınırlar zaten onları gerektirmez.
  if (disk !== 0 || startDisk !== 0) throw new ZipError("ZIP_UNSUPPORTED");
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    throw new ZipError("ZIP_UNSUPPORTED");
  }
  if (count > limits.entries) throw new ZipError("ZIP_TOO_MANY_ENTRIES");
  if (offset + size > tailStart + at) throw new ZipError("NOT_ZIP");

  const directory = await bytes(zip, offset, offset + size);
  const utf8 = new TextDecoder("utf-8");
  const entries: Entry[] = [];
  let cursor = 0;
  for (let index = 0; index < count; index++) {
    if (
      cursor + 46 > directory.byteLength ||
      directory.getUint32(cursor, true) !== CENTRAL
    ) {
      throw new ZipError("NOT_ZIP");
    }
    const nameLength = directory.getUint16(cursor + 28, true);
    const extraLength = directory.getUint16(cursor + 30, true);
    const commentLength = directory.getUint16(cursor + 32, true);
    const nameStart = directory.byteOffset + cursor + 46;
    if (cursor + 46 + nameLength > directory.byteLength) {
      throw new ZipError("NOT_ZIP");
    }
    const raw = new Uint8Array(directory.buffer, nameStart, nameLength);
    entries.push({
      // Windows arşivlerinde ters bölü görülür; tek ayraç kullanılır.
      name: utf8.decode(raw).replaceAll("\\", "/"),
      flags: directory.getUint16(cursor + 8, true),
      method: directory.getUint16(cursor + 10, true),
      compressedSize: directory.getUint32(cursor + 20, true),
      localOffset: directory.getUint32(cursor + 42, true),
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

class TooLarge extends Error {}

/**
 * Kaydı açar. Beyan edilen boyuta güvenilmez: açılan bayt sayılır, sınır
 * aşılınca akış kesilir. Böylece küçük görünen bomba belleği dolduramaz.
 */
async function extract(zip: Blob, entry: Entry, max: number): Promise<Blob> {
  const header = await bytes(zip, entry.localOffset, entry.localOffset + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL) {
    throw new ZipError("NOT_ZIP");
  }
  const start =
    entry.localOffset +
    30 +
    header.getUint16(26, true) +
    header.getUint16(28, true);
  const end = start + entry.compressedSize;
  if (end > zip.size) throw new ZipError("NOT_ZIP");
  const data = zip.slice(start, end);
  if (entry.method === 0) {
    if (data.size > max) throw new TooLarge();
    return data;
  }

  const reader = data
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new TooLarge();
      }
      parts.push(value);
    }
  } catch (error) {
    if (error instanceof TooLarge) throw error;
    // Bozuk sıkıştırma: kayıt alınmaz, worker'a gitmez.
    throw new ZipError("NOT_ZIP");
  }
  return new Blob(parts);
}

/**
 * Arşivdeki görselleri doğal sırayla dosyaya çevirir. Dosya adı arşivdeki
 * yoludur; yükleme kuyruğu da aynı sırayla ekler.
 */
export async function readZip(
  zip: Blob,
  limits: ZipLimits = ZIP_LIMITS,
): Promise<ZipImport> {
  if (zip.size > limits.archiveBytes) throw new ZipError("ZIP_TOO_LARGE");
  const entries = await readEntries(zip, limits);
  const skipped: ZipImport["skipped"] = [];
  const images: (Entry & { type: PageType })[] = [];
  for (const entry of entries) {
    if (!isSafePath(entry.name)) {
      skipped.push({ name: entry.name, reason: "UNSAFE_PATH" });
      continue;
    }
    if (isJunk(entry.name)) continue;
    const type = pageTypeOf(entry.name);
    if (!type) {
      skipped.push({ name: entry.name, reason: "NOT_IMAGE" });
      continue;
    }
    // Şifreli kayıt ya da tanınmayan sıkıştırma (yalnızca saklı ve deflate).
    if (entry.flags & 1 || (entry.method !== 0 && entry.method !== 8)) {
      skipped.push({ name: entry.name, reason: "UNSUPPORTED" });
      continue;
    }
    images.push({ ...entry, type });
  }
  if (images.length > limits.pages) throw new ZipError("TOO_MANY_PAGES");
  images.sort((a, b) => naturalCompare(a.name, b.name));

  const files: File[] = [];
  let total = 0;
  for (const entry of images) {
    const left = limits.totalBytes - total;
    let blob: Blob;
    try {
      blob = await extract(zip, entry, Math.min(limits.pageBytes, left + 1));
    } catch (error) {
      if (!(error instanceof TooLarge)) throw error;
      if (left < limits.pageBytes) throw new ZipError("CHAPTER_TOO_LARGE");
      skipped.push({ name: entry.name, reason: "FILE_TOO_LARGE" });
      continue;
    }
    total += blob.size;
    if (total > limits.totalBytes) throw new ZipError("CHAPTER_TOO_LARGE");
    files.push(new File([blob], entry.name, { type: entry.type }));
  }
  if (files.length === 0 && skipped.length === 0) {
    throw new ZipError("ZIP_EMPTY");
  }
  return { files, skipped };
}

export const isZip = (file: File) =>
  file.name.toLowerCase().endsWith(".zip") ||
  file.type === "application/zip" ||
  file.type === "application/x-zip-compressed";
