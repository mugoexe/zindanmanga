// Sunucu dışı yedek kovası: CLI (src/ops/offsite-backup.ts) ve worker'ın
// yedek tazeliği denetimi (src/server/ops-check.ts) ortak kullanır.

import {
  ListObjectsV2Command,
  S3Client,
  type _Object,
} from "@aws-sdk/client-s3";

export interface BackupStoreConfig {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  prefix: string;
}

export function backupClient(config: BackupStoreConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    },
  });
}

/** Kovadaki veritabanı yedekleri, eskiden yeniye. */
export async function listBackupDumps(
  client: S3Client,
  config: Pick<BackupStoreConfig, "bucket" | "prefix">,
): Promise<_Object[]> {
  const objects: _Object[] = [];
  let ContinuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: config.prefix,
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
