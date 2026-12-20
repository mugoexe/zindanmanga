import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";

const client = new S3Client({
  endpoint: env.STORAGE_ENDPOINT,
  region: "auto",
  forcePathStyle: true,
  // Varsayılanda SDK, imzalı adrese boş gövdenin sağlama toplamını yazar ve
  // tarayıcının gönderdiği dosya reddedilir. Yalnızca gereken işlemlerde hesapla.
  requestChecksumCalculation: "WHEN_REQUIRED",
  credentials: {
    accessKeyId: env.STORAGE_ACCESS_KEY,
    secretAccessKey: env.STORAGE_SECRET_KEY,
  },
});
const Bucket = env.STORAGE_BUCKET;

export async function putObject(
  Key: string,
  Body: Buffer,
  ContentType: string,
  CacheControl?: string,
): Promise<void> {
  await client.send(
    new PutObjectCommand({ Bucket, Key, Body, ContentType, CacheControl }),
  );
}

export async function getObject(
  Key: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }));
    return Body ? new Uint8Array(await Body.transformToByteArray()) : null;
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}

export async function deleteObject(Key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket, Key }));
}

/**
 * Tarayıcının dosyayı doğrudan depoya koyması için kısa ömürlü PUT adresi.
 * İçerik türü ve boyut imzaya girer; depo yine de tamamlamada denetlenir.
 */
export async function presignPut(
  Key: string,
  ContentType: string,
  ContentLength: number,
  expiresIn: number,
): Promise<string> {
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket, Key, ContentType, ContentLength }),
    { expiresIn, signableHeaders: new Set(["content-type", "content-length"]) },
  );
}

/** Nesne yoksa null. */
export async function headObject(
  Key: string,
): Promise<{ bytes: number; contentType: string } | null> {
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket, Key }));
    return {
      bytes: head.ContentLength ?? 0,
      contentType: head.ContentType ?? "",
    };
  } catch (error) {
    if (error instanceof NotFound || error instanceof NoSuchKey) return null;
    throw error;
  }
}
