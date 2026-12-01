import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "crypto";
import appConfig from "configs";

const KYC_CIPHER = "aes-256-gcm";
const KYC_KEY_VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function kycKey(): Buffer {
  const key = Buffer.from(appConfig.kycEncryptionKey, "base64");
  if (key.length !== 32) throw new Error("KYC_ENCRYPTION_KEY must be 32 bytes");
  return key;
}

export function encryptKycValue(plain: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(KYC_CIPHER, kycKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([
    Buffer.from([KYC_KEY_VERSION]),
    iv,
    cipher.getAuthTag(),
    ciphertext,
  ]);
}

export function decryptKycValue(blob: Buffer): string {
  const version = blob[0];
  if (version !== KYC_KEY_VERSION) {
    throw new Error(`unknown KYC key version ${version}`);
  }
  const iv = blob.subarray(1, 1 + IV_BYTES);
  const tag = blob.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ciphertext = blob.subarray(1 + IV_BYTES + TAG_BYTES);

  const decipher = createDecipheriv(KYC_CIPHER, kycKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    "utf8",
  );
}
