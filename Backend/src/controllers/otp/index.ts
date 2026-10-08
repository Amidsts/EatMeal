import { RouteError } from "configs/errors";
import { addItem, getItemByKey, deleteItem } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { generateOtp } from "./util_otp";
import createLogger, { ModuleType } from "utils/logger";
import { VerifyOtpResponse } from "./types_otp";
import appConfig from "configs";
import { UserEntity } from "models/users/users.entity";
// import { sendOtpEmail } from "configs/mailgun/emailTemplates";
import { prepareLoginToken } from "controllers/auth/util_auth";

const logger = createLogger(ModuleType.Controller, "OTP");

export async function createOtp(email: string): Promise<{ code: string }> {
  logger.info("otp creation request", { email });
  const code = generateOtp();

  const key = redisKeys.otpKey(email);

  await addItem(key, code, appConfig.otpTtlSeconds);
  logger.info("otp stored in redis", { email });
  return { code };
}

export async function verifyAuthOtp(
  email: string,
  code: string,
): Promise<VerifyOtpResponse> {
  logger.info("otp verification request", { email });
  const key = redisKeys.otpKey(email);
  const stored = await getItemByKey(key);

  if (!stored || stored !== code) {
    const error = new RouteError("Invalid or expired OTP");
    logger.info("otp verification failed", { email });
    throw error;
  }

  await deleteItem(key);
  logger.info("otp verified and consumed", { email });

  const user = await UserEntity.findOneBy({ email });
  let response: VerifyOtpResponse = {
    isOtpVerified: true,
    user: user ?? undefined,
  };

  if (user && user.isComplete) {
    logger.info("generating access token for user", { userId: user.id });
    const { accessToken, refreshToken, refreshTokenExpiresAt } =
      await prepareLoginToken({ user });
    response = {
      accessToken,
      refreshToken,
      refreshTokenExpiresAt,
      ...response,
    };
  }

  return response;
}

export async function resendOtp(email: string): Promise<{ message: string }> {
  logger.info("otp resend request", { email });
  const otp = await createOtp(email);
  // await sendOtpEmail(email, otp.code);
  logger.info("otp resent to email", { email, otp });
  return { message: "OTP code has been sent to your email" };
}
