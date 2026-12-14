import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { sendOtpEmail } from "configs/mailgun/emailTemplates";
import { ConfigKeys } from "controllers/config/configKeys";
import { getNumberConfig } from "controllers/config";
import { errors } from "utils/errors";
import { generateOtp } from "./util_otp";
import { OtpCodeType, OtpDetails, OtpPurpose } from "./types_otp";
import createLogger, { ModuleType } from "utils/logger";

export * from "./types_otp";

const logger = createLogger(ModuleType.Controller, "OTP");

/**
 * Generates and stores a code, then emails it in the background so the caller
 * does not wait on the email provider.
 */
export async function sendOtp({
  purpose,
  sendTo,
}: {
  purpose: OtpPurpose;
  sendTo: string;
}): Promise<OtpDetails> {
  const ttlSeconds = await getNumberConfig(ConfigKeys.OTP_TTL_SECONDS, 60);
  const code = generateOtp();
  const otpKey = redisKeys.otpKey(purpose, sendTo);
  await redisClient.set(otpKey, code, "EX", ttlSeconds);

  sendOtpEmail(sendTo, code, ttlSeconds)
    .catch((error) => {
      logger.error("otp email not sent", {
        purpose,
        sendTo,
        error: error?.message,
      });
      return redisClient.del(otpKey);
    })
    .catch((error) =>
      logger.error("undelivered otp not cleared", {
        purpose,
        sendTo,
        error: error?.message,
      }),
    );

  return {
    codeLength: code.length,
    codeType: OtpCodeType.NUMERIC,
    expiresInSeconds: ttlSeconds,
  };
}

export async function verifyOtp({
  purpose,
  sendTo,
  code,
}: {
  purpose: OtpPurpose;
  sendTo: string;
  code: string;
}): Promise<void> {
  const otpKey = redisKeys.otpKey(purpose, sendTo);
  const storedOtp = await redisClient.get(otpKey);

  if (!storedOtp) {
    throw new RouteError(errors.OTP_EXPIRED, 400);
  }

  if (storedOtp !== code) {
    throw new RouteError(errors.OTP_INVALID, 400);
  }

  const deleted = await redisClient.del(otpKey);
  if (deleted !== 1) {
    throw new RouteError(errors.OTP_EXPIRED, 400);
  }
}
