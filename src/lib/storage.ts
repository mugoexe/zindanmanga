import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "@/lib/env";

const client = new S3Client({
  endpoint: env.STORAGE_ENDPOINT,
  region: "auto",
  forcePathStyle: true,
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
): Promise<void> {
  await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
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
