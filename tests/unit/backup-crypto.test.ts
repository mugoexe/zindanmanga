import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BackupDecryptError,
  decryptFile,
  encryptFile,
  parseBackupKey,
} from "@/lib/backup-crypto";

let dir: string;
const key = randomBytes(32);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "yedek-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function roundTrip(data: Buffer, decryptKey = key): Promise<Buffer> {
  await writeFile(join(dir, "a.dump"), data);
  await encryptFile(join(dir, "a.dump"), join(dir, "a.enc"), key);
  await decryptFile(join(dir, "a.enc"), join(dir, "b.dump"), decryptKey);
  return readFile(join(dir, "b.dump"));
}

describe("yedek şifreleme", () => {
  it("büyük dosyayı aynen geri açar ve düz metni dosyada bırakmaz", async () => {
    const data = Buffer.concat([
      Buffer.from("PGDMP gizli@ornek.test "),
      randomBytes(3_000_000),
    ]);
    expect((await roundTrip(data)).equals(data)).toBe(true);
    const encrypted = await readFile(join(dir, "a.enc"));
    expect(encrypted.subarray(0, 4).toString()).toBe("ZNDB");
    expect(encrypted.includes(Buffer.from("gizli@ornek.test"))).toBe(false);
    expect(encrypted.length).toBe(data.length + 4 + 1 + 12 + 16);
  });

  it("boş dosyayı da şifreler", async () => {
    expect((await roundTrip(Buffer.alloc(0))).length).toBe(0);
  });

  it("aynı dosyanın iki şifreli hali farklıdır (rastgele IV)", async () => {
    await writeFile(join(dir, "a.dump"), "aynı");
    await encryptFile(join(dir, "a.dump"), join(dir, "1.enc"), key);
    await encryptFile(join(dir, "a.dump"), join(dir, "2.enc"), key);
    const [one, two] = await Promise.all([
      readFile(join(dir, "1.enc")),
      readFile(join(dir, "2.enc")),
    ]);
    expect(one.equals(two)).toBe(false);
  });

  it("yanlış anahtarla açmaz, yarım dosya bırakmaz", async () => {
    await expect(
      roundTrip(Buffer.from("veri"), randomBytes(32)),
    ).rejects.toThrow(BackupDecryptError);
    expect(await readdir(dir)).toEqual(["a.dump", "a.enc"]);
  });

  it("değiştirilmiş dosyayı açmaz", async () => {
    await writeFile(join(dir, "a.dump"), randomBytes(1000));
    await encryptFile(join(dir, "a.dump"), join(dir, "a.enc"), key);
    const encrypted = await readFile(join(dir, "a.enc"));
    encrypted.writeUInt8(encrypted.readUInt8(100) ^ 1, 100);
    await writeFile(join(dir, "a.enc"), encrypted);
    await expect(
      decryptFile(join(dir, "a.enc"), join(dir, "b.dump"), key),
    ).rejects.toThrow(BackupDecryptError);
  });

  it("şifresiz dosyayı tanır", async () => {
    await writeFile(join(dir, "a.enc"), randomBytes(100));
    await expect(
      decryptFile(join(dir, "a.enc"), join(dir, "b.dump"), key),
    ).rejects.toThrow("şifreli yedek değil");
  });

  it("anahtar 32 bayt olmalı", () => {
    expect(parseBackupKey(randomBytes(32).toString("base64")).length).toBe(32);
    expect(() => parseBackupKey(randomBytes(16).toString("base64"))).toThrow();
  });
});
