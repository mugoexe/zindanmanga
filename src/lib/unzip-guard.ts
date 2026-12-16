import { inflateRawSync } from "node:zlib";

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;

/**
 * Küçük dosyadan gigabaytlarca veri açan zip'lere karşı: bütün girdileri
 * sınırlı bellekle açmayı dener. Olağan dışı veya büyük arşivde false döner.
 */
export function isSafeZip(file: Buffer, maxBytes: number): boolean {
  try {
    const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0 || file.readUInt32LE(end) !== END) return false;
    const count = file.readUInt16LE(end + 10);
    const size = file.readUInt32LE(end + 12);
    let at = file.readUInt32LE(end + 16);
    // Dosya listesi tam sondan önce bitmeli: okuyucu ile aynı listeyi görürüz.
    if (count === 0 || count > 2000 || at + size !== end) return false;

    let left = maxBytes;
    for (let index = 0; index < count; index += 1) {
      if (file.readUInt32LE(at) !== ENTRY) return false;
      const method = file.readUInt16LE(at + 10);
      const packed = file.readUInt32LE(at + 20);
      const local = file.readUInt32LE(at + 42);
      if (file.readUInt32LE(local) !== LOCAL) return false;
      const start =
        local +
        30 +
        file.readUInt16LE(local + 26) +
        file.readUInt16LE(local + 28);
      if (start + packed > file.length) return false;

      const data = file.subarray(start, start + packed);
      if (method === 8) {
        left -= inflateRawSync(data, {
          maxOutputLength: Math.max(left, 1),
        }).length;
      } else if (method === 0) left -= packed;
      else return false;
      if (left <= 0) return false;

      at +=
        46 +
        file.readUInt16LE(at + 28) +
        file.readUInt16LE(at + 30) +
        file.readUInt16LE(at + 32);
    }
    return at === end;
  } catch {
    return false;
  }
}
