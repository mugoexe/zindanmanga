import sharp from "sharp";

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);

export const AVATAR_SIZE = { width: 256, height: 256 };
export const COVER_SIZE = { width: 800, height: 1200 };
/** Ürün görselleri kare kırpılır: listede ve galeride aynı oran. */
export const PRODUCT_IMAGE_SIZE = { width: 1200, height: 1200 };

/**
 * Görseli çözüp baştan üretir. Dosya adına ve bildirilen türe güvenilmez;
 * konum gibi gizli bilgiler ve dosyaya eklenmiş başka veriler kaybolur.
 * Görsel değilse null döner.
 */
export async function toWebp(
  input: Uint8Array,
  { width, height }: { width: number; height: number },
): Promise<Buffer | null> {
  try {
    // Küçük dosyadan dev görsel açan saldırılara karşı piksel sınırı.
    const image = sharp(input, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!FORMATS.has(format)) return null;
    return await image
      .autoOrient()
      .resize(width, height, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}
