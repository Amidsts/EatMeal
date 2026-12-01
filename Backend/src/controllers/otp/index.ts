import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { sendOtpEmail } from "configs/mailgun/emailTemplates";
import { ConfigKeys } from "controllers/config/configKeys";
import { getNumberConfig } from "controllers/config";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { generateOtp } from "./util_otp";
import { OtpPurpose } from "./types_otp";

export * from "./types_otp";

const logger = createLogger(ModuleType.Controller, "OTP");

export async function sendOtp({
  purpose,
  sendTo,
}: {
  purpose: OtpPurpose;
  sendTo: string;
}): Promise<void> {
  const ttlSeconds = await getNumberConfig(ConfigKeys.OTP_TTL_SECONDS, 60);
  const otpKey = redisKeys.otpKey(purpose, sendTo);
  const code = generateOtp();

  await redisClient.set(otpKey, code, "EX", ttlSeconds);

  try {
    await sendOtpEmail(sendTo, code, ttlSeconds);
  } catch (error: any) {
    await redisClient.del(otpKey);
    throw new RouteError(errors.OTP_SEND_FAILED, 503);
  }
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
