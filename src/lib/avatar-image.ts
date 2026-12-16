import sharp from "sharp";

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const SIZE = 256;
const FORMATS = new Set(["jpeg", "png", "webp"]);

/**
 * Görseli çözüp baştan üretir. Dosya adına ve bildirilen türe güvenilmez;
 * konum gibi gizli bilgiler ve dosyaya eklenmiş başka veriler kaybolur.
 * Görsel değilse null döner.
 */
export async function toAvatar(input: Uint8Array): Promise<Buffer | null> {
  try {
    // Küçük dosyadan dev görsel açan saldırılara karşı piksel sınırı.
    const image = sharp(input, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!FORMATS.has(format)) return null;
    return await image
      .autoOrient()
      .resize(SIZE, SIZE, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}
