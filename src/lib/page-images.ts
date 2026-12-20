import { createHash } from "node:crypto";
import { encode } from "blurhash";
import sharp, { type Metadata, type OutputInfo } from "sharp";

// Okuyucunun ekrana göre seçtiği genişlikler. En geniş varyanttan büyüğü saklanmaz.
export const PAGE_WIDTHS = [720, 1080, 1440] as const;
// Uzun şeritler bu yükseklikten kısa parçalara bölünür: ilk parça hızlı açılır.
export const SEGMENT_MAX_HEIGHT = 1800;
const MAX_WIDTH = 1440;
const MIN_WIDTH = 200;
// En geniş varyanta küçültüldükten sonraki yükseklik. Ham piksel belleği sınırlı kalsın.
const MAX_HEIGHT = 20_000;
// Küçük dosyadan dev görsel açan saldırılara karşı.
const MAX_INPUT_PIXELS = 100_000_000;
const FORMATS = new Set(["jpeg", "png", "webp"]);

export type PageImageError =
  "INVALID_IMAGE" | "ANIMATED" | "TOO_SMALL" | "TOO_LARGE";

export type PageFile = {
  width: number;
  height: number;
  format: "webp" | "avif";
  hash: string;
  data: Buffer;
};

export type ProcessedSegment = {
  width: number;
  height: number;
  blurhash: string;
  files: PageFile[];
};

export type ProcessedPage = {
  width: number;
  height: number;
  segments: ProcessedSegment[];
};

/** Görselin genişliğine göre üretilecek varyant genişlikleri, küçükten büyüğe. */
export function variantWidths(width: number): number[] {
  const top = Math.min(width, MAX_WIDTH);
  return [...PAGE_WIDTHS.filter((candidate) => candidate < top), top];
}

/** Yüksekliği en az parçayla, birbirine en yakın boylarda böler. */
export function segmentHeights(height: number): number[] {
  const count = Math.ceil(height / SEGMENT_MAX_HEIGHT);
  const base = Math.floor(height / count);
  const extra = height - base * count;
  return Array.from({ length: count }, (_, index) =>
    index < extra ? base + 1 : base,
  );
}

const hash = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex").slice(0, 16);

async function blurhashOf(
  pixels: Buffer,
  width: number,
  height: number,
): Promise<string> {
  const small = Math.max(1, Math.round((32 * height) / width));
  const { data, info } = await sharp(pixels, {
    raw: { width, height, channels: 3 },
  })
    .resize(32, small, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return encode(new Uint8ClampedArray(data), info.width, info.height, 4, 3);
}

/**
 * Yüklenen sayfayı doğrular ve okura gidecek dosyaları üretir. Görsel baştan
 * kodlanır: EXIF, konum ve dosyaya eklenmiş başka veriler kaybolur. Saydam
 * alanlar beyaz olur.
 */
export async function processPageImage(
  input: Uint8Array,
): Promise<ProcessedPage | { error: PageImageError }> {
  const options = { limitInputPixels: MAX_INPUT_PIXELS };
  let meta: Metadata;
  try {
    meta = await sharp(input, options).metadata();
  } catch {
    return { error: "INVALID_IMAGE" };
  }
  if (!FORMATS.has(meta.format)) return { error: "INVALID_IMAGE" };
  if ((meta.pages ?? 1) > 1) return { error: "ANIMATED" };

  // 5-8 yönlü fotoğraflar döndürülünce en ve boy yer değiştirir.
  const turned = (meta.orientation ?? 1) >= 5;
  const sourceWidth = turned ? meta.height : meta.width;
  const sourceHeight = turned ? meta.width : meta.height;
  if (sourceWidth < MIN_WIDTH) return { error: "TOO_SMALL" };
  const width = Math.min(sourceWidth, MAX_WIDTH);
  if (Math.round((sourceHeight * width) / sourceWidth) > MAX_HEIGHT) {
    return { error: "TOO_LARGE" };
  }

  let decoded: { data: Buffer; info: OutputInfo };
  try {
    decoded = await sharp(input, options)
      .autoOrient()
      .resize(width)
      .flatten({ background: "#ffffff" })
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    return { error: "INVALID_IMAGE" };
  }
  const { data, info } = decoded;
  const raw = { width: info.width, height: info.height, channels: 3 as const };
  const widths = variantWidths(info.width);

  const segments: ProcessedSegment[] = [];
  let top = 0;
  for (const height of segmentHeights(info.height)) {
    const pixels = await sharp(data, { raw })
      .extract({ left: 0, top, width: info.width, height })
      .raw()
      .toBuffer();
    top += height;
    const pieceRaw = { width: info.width, height, channels: 3 as const };

    const files: PageFile[] = [];
    for (const target of widths) {
      const scaled = sharp(pixels, { raw: pieceRaw }).resize(target);
      for (const format of ["webp", "avif"] as const) {
        const encoded =
          format === "webp"
            ? scaled.clone().webp({ quality: 80 })
            : scaled.clone().avif({ quality: 50, effort: 3 });
        const output = await encoded.toBuffer({ resolveWithObject: true });
        files.push({
          width: output.info.width,
          height: output.info.height,
          format,
          hash: hash(output.data),
          data: output.data,
        });
      }
    }
    segments.push({
      width: info.width,
      height,
      blurhash: await blurhashOf(pixels, info.width, height),
      files,
    });
  }
  return { width: info.width, height: info.height, segments };
}
