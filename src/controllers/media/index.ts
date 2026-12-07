import dns from "dns";
import https from "https";
import net from "net";
import { randomUUID } from "crypto";
import axios from "axios";
import appConfig from "configs";
import { RouteError } from "configs/errors";
import { objectUrl, putPrivateObject } from "configs/s3";
import { IngestedFile } from "./types_media";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "MEDIA");

const DOWNLOAD_TIMEOUT_MS = 15000;

// Addresses a client-supplied URL must never reach (SSRF).
const blockedAddresses = new net.BlockList();
for (const [prefix, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedAddresses.addSubnet(prefix, bits, "ipv4");
}
for (const [prefix, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockedAddresses.addSubnet(prefix, bits, "ipv6");
}

export function isBlockedAddress(address: string): boolean {
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is checked as IPv4
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return blockedAddresses.check(mapped[1], "ipv4");
  const family = net.isIP(address);
  if (!family) return true;
  return blockedAddresses.check(address, family === 4 ? "ipv4" : "ipv6");
}

export function isAllowedUploadHost(hostname: string, allowedHosts: string[]): boolean {
  const host = hostname.toLowerCase();
  return allowedHosts.some((allowed) =>
    allowed.startsWith("*.") ? host.endsWith(allowed.slice(1)) : host === allowed,
  );
}

/**
 * Resolves through the same lookup the socket uses, so a DNS answer cannot
 * change between the check and the connect (rebinding).
 */
const guardedLookup: typeof dns.lookup = ((
  hostname: string,
  options: dns.LookupOptions,
  callback: (...args: any[]) => void,
) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((a) => isBlockedAddress(a.address))) {
      return callback(new Error(`blocked address for ${hostname}`));
    }
    if (options?.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}) as typeof dns.lookup;

const guardedAgent = new https.Agent({ lookup: guardedLookup });

/** Content type from magic bytes; the sender's Content-Type is not trusted. */
export function sniffMimeType(body: Buffer): string | null {
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) {
    return "image/jpeg";
  }
  if (body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (
    body.length >= 12 &&
    body.subarray(0, 4).toString("ascii") === "RIFF" &&
    body.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (body.length >= 5 && body.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function uploadInvalid() {
  return new RouteError(errors.KYC_UPLOAD_INVALID, 422);
}

export function assertIngestableUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw uploadInvalid();
  }
  if (url.protocol !== "https:" || url.username || url.password) throw uploadInvalid();
  if (!isAllowedUploadHost(url.hostname, appConfig.kycUploadAllowedHosts)) {
    throw uploadInvalid();
  }
  // literal IPs skip DNS, so check them here
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, ""))) throw uploadInvalid();
  return url;
}

async function download(url: URL): Promise<Buffer> {
  const maxBytes = appConfig.kycMaxUploadBytes;
  const response = await axios.get<ArrayBuffer>(url.toString(), {
    responseType: "arraybuffer",
    httpsAgent: guardedAgent,
    maxRedirects: 0,
    timeout: DOWNLOAD_TIMEOUT_MS,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    proxy: false,
    validateStatus: (status) => status === 200,
  });
  return Buffer.from(response.data);
}

/**
 * Copies a file from the client's temporary storage URL into the private S3
 * bucket under `<folder>/<userId>/` and returns its stable S3 URL. Nothing is
 * written to the database here; the caller stores the URL on its own row.
 */
export async function ingestFromUrl({
  userId,
  url: rawUrl,
  folder,
}: {
  userId: string;
  url: string;
  folder: string;
}): Promise<IngestedFile> {
  const url = assertIngestableUrl(rawUrl);

  let body: Buffer;
  try {
    body = await download(url);
  } catch (error) {
    logger.info("media download failed", {
      userId,
      host: url.hostname,
      error: (error as Error).message,
    });
    throw uploadInvalid();
  }

  const mimeType = sniffMimeType(body);
  if (!mimeType) {
    logger.info("media type not allowed", { userId, host: url.hostname });
    throw uploadInvalid();
  }

  const key = `${folder}/${userId}/${randomUUID()}.${EXTENSIONS[mimeType]}`;
  await putPrivateObject({ key, body, contentType: mimeType });

  logger.info("media ingested", { userId, key, mimeType, sizeBytes: body.length });
  return { url: objectUrl(key), key, mimeType, sizeBytes: body.length };
}
