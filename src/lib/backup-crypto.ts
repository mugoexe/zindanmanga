// Yedek dosyalarının şifrelenmesi (AES-256-GCM). Sunucu dışına giden her yedek
// bununla şifrelenir; anahtar olmadan okunamaz, değiştirilirse açılmaz.
//
// Biçim: "ZNDB" | sürüm (1 bayt) | IV (12 bayt) | şifreli veri | etiket (16 bayt)
// Akış halinde çalışır, büyük yedekler belleğe alınmaz.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rename, rm, stat } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const MAGIC = Buffer.from("ZNDB");
const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + 1 + IV_BYTES;

export class BackupDecryptError extends Error {}

/** `openssl rand -base64 32` çıktısını 32 baytlık anahtara çevirir. */
export function parseBackupKey(base64: string): Buffer {
  const key = Buffer.from(base64.trim(), "base64");
  if (key.length !== 32) {
    throw new Error(
      "BACKUP_ENCRYPTION_KEY 32 bayt olmalı (openssl rand -base64 32)",
    );
  }
  return key;
}

/** Yarım kalan dosya hedefte görünmesin diye önce .part'a yazar. */
async function writeAtomically(
  target: string,
  write: (part: string) => Promise<void>,
): Promise<void> {
  const part = `${target}.part`;
  try {
    await write(part);
    await rename(part, target);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

export async function encryptFile(
  source: string,
  target: string,
  key: Buffer,
): Promise<void> {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const header = Buffer.concat([MAGIC, Buffer.from([VERSION]), iv]);
  await writeAtomically(target, async (part) => {
    let headerSent = false;
    const framed = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        if (!headerSent) {
          headerSent = true;
          this.push(header);
        }
        done(null, chunk);
      },
      flush(done) {
        if (!headerSent) this.push(header);
        done(null, cipher.getAuthTag());
      },
    });
    await pipeline(
      createReadStream(source),
      cipher,
      framed,
      createWriteStream(part),
    );
  });
}

export async function decryptFile(
  source: string,
  target: string,
  key: Buffer,
): Promise<void> {
  const { size } = await stat(source);
  if (size < HEADER_BYTES + TAG_BYTES) {
    throw new BackupDecryptError("Dosya şifreli yedek değil (çok kısa)");
  }
  const handle = await open(source, "r");
  const header = Buffer.alloc(HEADER_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await handle.read(header, 0, HEADER_BYTES, 0);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new BackupDecryptError("Dosya şifreli yedek değil");
  }
  if (header[MAGIC.length] !== VERSION) {
    throw new BackupDecryptError(
      `Bilinmeyen yedek sürümü: ${header[MAGIC.length]}`,
    );
  }
  const iv = header.subarray(MAGIC.length + 1);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  await writeAtomically(target, async (part) => {
    try {
      // Boş yedekte şifreli veri yoktur; okuma aralığı boş olamayacağı için ayrı.
      const body =
        size > HEADER_BYTES + TAG_BYTES
          ? createReadStream(source, {
              start: HEADER_BYTES,
              end: size - TAG_BYTES - 1,
            })
          : Readable.from([]);
      await pipeline(body, decipher, createWriteStream(part));
    } catch (error) {
      // GCM etiketi tutmazsa: yanlış anahtar ya da değiştirilmiş dosya.
      throw new BackupDecryptError(
        `Yedek açılamadı: anahtar yanlış ya da dosya bozuk (${(error as Error).message})`,
      );
    }
  });
}
