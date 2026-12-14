import { randomInt } from "crypto";
import { OTP_CODE_LENGTH } from "./types_otp";

/**
 * Generate a random numeric code of OTP_CODE_LENGTH digits that never starts with 0
 */
export function generateOtp(): string {
  return randomInt(
    10 ** (OTP_CODE_LENGTH - 1),
    10 ** OTP_CODE_LENGTH,
  ).toString();
}
