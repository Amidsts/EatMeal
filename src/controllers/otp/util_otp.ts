import { randomInt } from "crypto";

/**
 * Generate a random 6-digit numeric code
 */
export function generateOtp(): string {
  return randomInt(100000, 1000000).toString();
}
