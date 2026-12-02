import crypto from "crypto";
import appConfig from "configs";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function key(): Buffer {
  const buf = Buffer.from(appConfig.kycEncryptionKey, "base64");
  if (buf.length !== 32) {
    throw new Error("KYC_ENCRYPTION_KEY must be base64 of 32 bytes");
  }
  return buf;
}

/** AES-256-GCM. Output layout: iv(12) | tag(16) | ciphertext. */
export function encryptText(plaintext: string): Buffer {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptText(payload: Buffer): string {
  const iv = payload.subarray(0, IV_BYTES);
  const tag = payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = payload.subarray(IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv(ALGORITHM, key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Keeps the last 4 characters readable, e.g. 12345678901 → *******8901. */
export function maskNumber(value: string): string {
  return "*".repeat(Math.max(value.length - 4, 0)) + value.slice(-4);
}
