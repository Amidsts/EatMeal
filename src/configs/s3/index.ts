import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import appConfig from "configs";

const { s3 } = appConfig;

export const s3Client = new S3Client({
  region: s3.region,
  endpoint: s3.endpoint,
  // MinIO serves buckets by path, not virtual host
  forcePathStyle: !!s3.endpoint,
  credentials: {
    accessKeyId: s3.accessKeyId,
    secretAccessKey: s3.secretAccessKey,
  },
});

/** Bucket is private: no ACL is set, objects are read through presigned URLs only. */
export async function putPrivateObject({
  key,
  body,
  contentType,
}: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<void> {
  await s3Client.send(
    new PutObjectCommand({
      Bucket: s3.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

/** Stable URL of an object (the bucket stays private; read via presigned GET). */
export function objectUrl(key: string): string {
  if (s3.endpoint) return `${s3.endpoint.replace(/\/+$/, "")}/${s3.bucket}/${key}`;
  return `https://${s3.bucket}.s3.${s3.region}.amazonaws.com/${key}`;
}

/** Inverse of objectUrl. */
export function keyFromObjectUrl(url: string): string {
  const { pathname } = new URL(url);
  const path = decodeURIComponent(pathname.replace(/^\/+/, ""));
  return s3.endpoint ? path.slice(s3.bucket.length + 1) : path;
}

export async function getPresignedGetUrl(key: string, expiresInSeconds = 300): Promise<string> {
  return getSignedUrl(s3Client, new GetObjectCommand({ Bucket: s3.bucket, Key: key }), {
    expiresIn: expiresInSeconds,
  });
}
