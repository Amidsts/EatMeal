import { Storage } from "@google-cloud/storage";
import appConfig from "configs";

const { gcs } = appConfig;

const GCS_HOST = "https://storage.googleapis.com";

export const storage = new Storage({
  projectId: gcs.projectId || undefined,
  credentials: gcs.credentialsJson
    ? JSON.parse(Buffer.from(gcs.credentialsJson, "base64").toString("utf8"))
    : undefined,
});

export async function uploadToGcsBucket({
  key,
  body,
  contentType,
}: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<string> {
  await storage
    .bucket(gcs.bucket)
    .file(key)
    .save(body, { contentType, resumable: false });
  return `${GCS_HOST}/${gcs.bucket}/${key}`;
}

export function keyFromObjectUrl(url: string): string {
  const { pathname } = new URL(url);
  const path = decodeURIComponent(pathname.replace(/^\/+/, ""));
  return path.slice(gcs.bucket.length + 1);
}

export async function getSignedReadUrl(
  key: string,
  expiresInSeconds = 300,
): Promise<string> {
  const [url] = await storage
    .bucket(gcs.bucket)
    .file(key)
    .getSignedUrl({
      version: "v4",
      action: "read",
      expires: Date.now() + expiresInSeconds * 1000,
    });
  return url;
}
