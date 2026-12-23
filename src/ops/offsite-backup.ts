// Veritabanı yedeğinin sunucu dışı, şifreli kopyası.
//
//   tsx src/ops/offsite-backup.ts upload backups/zindan-<zaman>.dump
//   tsx src/ops/offsite-backup.ts list
//   tsx src/ops/offsite-backup.ts fetch <ad|son> <klasör>
//
// Canlıda cron'dan scripts/db-backup-offsite.sh çağırır (docs/OPERATIONS.md).
// Uygulamanın depolama anahtarlarını değil, yalnızca yedek kovasına yetkili
// BACKUP_S3_* anahtarlarını kullanır. Yüklenen kopya silinmez; saklama kovanın
// kilit ve yaşam döngüsü kurallarıyla yönetilir.

import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type _Object,
} from "@aws-sdk/client-s3";
import { decryptFile, encryptFile, parseBackupKey } from "@/lib/backup-crypto";
import { z } from "@/lib/zod";

const config = z
  .object({
    BACKUP_S3_ENDPOINT: z.url(),
    BACKUP_S3_BUCKET: z.string().min(1),
    BACKUP_S3_ACCESS_KEY: z.string().min(1),
    BACKUP_S3_SECRET_KEY: z.string().min(1),
    BACKUP_S3_PREFIX: z.string().default("db/"),
    BACKUP_ENCRYPTION_KEY: z.string().min(1),
  })
  .safeParse(process.env);
if (!config.success) {
  const missing = config.error.issues.map((issue) => issue.path.join("."));
  console.error(`Eksik ya da geçersiz ayar: ${missing.join(", ")}`);
  process.exit(2);
}
const env = config.data;
const key = parseBackupKey(env.BACKUP_ENCRYPTION_KEY);
const Bucket = env.BACKUP_S3_BUCKET;

const client = new S3Client({
  endpoint: env.BACKUP_S3_ENDPOINT,
  region: "auto",
  forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED",
  credentials: {
    accessKeyId: env.BACKUP_S3_ACCESS_KEY,
    secretAccessKey: env.BACKUP_S3_SECRET_KEY,
  },
});

async function md5Base64(file: string): Promise<string> {
  const hash = createHash("md5");
  await pipeline(createReadStream(file), hash);
  return hash.digest("base64");
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

async function withTempDir<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "zindan-yedek-"));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Dosyayı şifreler ve yükler. Content-MD5 ile kova bozuk gelen yüklemeyi reddeder. */
async function uploadOne(file: string, dir: string): Promise<number> {
  const encrypted = join(dir, `${basename(file)}.enc`);
  await encryptFile(file, encrypted, key);
  const { size } = await stat(encrypted);
  await client.send(
    new PutObjectCommand({
      Bucket,
      Key: `${env.BACKUP_S3_PREFIX}${basename(encrypted)}`,
      Body: createReadStream(encrypted),
      ContentLength: size,
      ContentMD5: await md5Base64(encrypted),
      ContentType: "application/octet-stream",
    }),
  );
  return size;
}

async function upload(file: string | undefined): Promise<void> {
  if (!file || !(await exists(file))) {
    throw new Error(`Yedek dosyası yok: ${file ?? "(verilmedi)"}`);
  }
  const started = Date.now();
  await withTempDir(async (dir) => {
    const size = await uploadOne(file, dir);
    // Satır sayıları geri yükleme tatbikatının karşılaştırması için.
    if (await exists(`${file}.counts`)) await uploadOne(`${file}.counts`, dir);
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(
      `Yüklendi: ${Bucket}/${env.BACKUP_S3_PREFIX}${basename(file)}.enc (${(size / 1e6).toFixed(1)} MB, ${seconds} sn)`,
    );
  });
}

async function listDumps(): Promise<_Object[]> {
  const objects: _Object[] = [];
  let ContinuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket,
        Prefix: env.BACKUP_S3_PREFIX,
        ContinuationToken,
      }),
    );
    objects.push(...(page.Contents ?? []));
    ContinuationToken = page.NextContinuationToken;
  } while (ContinuationToken);
  // Ad UTC zaman damgası taşıdığı için ada göre sıra, zamana göre sıradır.
  return objects
    .filter((object) => object.Key?.endsWith(".dump.enc"))
    .sort((a, b) => (a.Key ?? "").localeCompare(b.Key ?? ""));
}

async function list(): Promise<void> {
  const dumps = await listDumps();
  if (dumps.length === 0) console.log("Kovada yedek yok.");
  for (const object of dumps) {
    const name = (object.Key ?? "").slice(env.BACKUP_S3_PREFIX.length);
    console.log(
      `${name}  ${((object.Size ?? 0) / 1e6).toFixed(1)} MB  ${object.LastModified?.toISOString() ?? ""}`,
    );
  }
}

async function download(objectKey: string, target: string): Promise<void> {
  const response = await client.send(
    new GetObjectCommand({ Bucket, Key: objectKey }),
  );
  if (!(response.Body instanceof Readable)) {
    throw new Error(`Beklenmeyen yanıt gövdesi: ${objectKey}`);
  }
  await pipeline(response.Body, createWriteStream(target));
}

/** İndirir, çözer; geri yükleme için `pnpm db:restore-check <klasör>/<ad>.dump`. */
async function fetch(name: string | undefined, outDir: string | undefined) {
  if (!name || !outDir) throw new Error("Kullanım: fetch <ad|son> <klasör>");
  let dumpKey: string;
  if (name === "son") {
    const latest = (await listDumps()).at(-1)?.Key;
    if (!latest) throw new Error("Kovada yedek yok.");
    dumpKey = latest;
  } else {
    const file = name.endsWith(".enc") ? name : `${name}.enc`;
    dumpKey = `${env.BACKUP_S3_PREFIX}${file}`;
  }
  const dumpName = basename(dumpKey, ".enc");
  await withTempDir(async (dir) => {
    for (const [objectKey, plain] of [
      [dumpKey, dumpName],
      [
        dumpKey.replace(/\.dump\.enc$/, ".dump.counts.enc"),
        `${dumpName}.counts`,
      ],
    ] as const) {
      const encrypted = join(dir, basename(objectKey));
      try {
        await download(objectKey, encrypted);
      } catch (error) {
        // Satır sayısı dosyası yoksa tatbikat yalnızca yüklemeyi dener.
        if (plain.endsWith(".counts")) continue;
        throw error;
      }
      await decryptFile(encrypted, join(outDir, plain), key);
    }
  });
  console.log(`İndirildi ve çözüldü: ${join(outDir, dumpName)}`);
}

const [command, ...args] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = {
  upload: () => upload(args[0]),
  list,
  fetch: () => fetch(args[0], args[1]),
};
const run = command ? commands[command] : undefined;
if (!run) {
  console.error(
    "Kullanım: offsite-backup.ts upload <dosya> | list | fetch <ad|son> <klasör>",
  );
  process.exit(2);
}
run().catch((error: unknown) => {
  console.error(
    `Hata: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
