import { InternalError, RouteError } from "configs/errors";
import { deleteItem, getItemByKey, redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { generateOtp } from "./util_otp";
import createLogger, { ModuleType } from "utils/logger";
import { VerifyOtpResponse } from "./types_otp";
import appConfig from "configs";
import { UserEntity } from "models/users/users.entity";
import { prepareLoginToken } from "controllers/auth/util_auth";
import {
  getPendingOnboardingSteps,
  OnboardingStep,
} from "controllers/onboarding";
import { errors } from "utils/errors";
// import { sendOtpEmail } from "configs/mailgun/emailTemplates";

const logger = createLogger(ModuleType.Controller, "OTP");

const { otpTtlSeconds } = appConfig;

export async function createOtp(email: string): Promise<void> {
  logger.info("otp creation request", { email });

  const key = redisKeys.otpAuthKey(email);
  const code = generateOtp();

  const created = await redisClient.set(key, code, "EX", otpTtlSeconds, "NX");
  if (!created) {
    const ttl = await redisClient.ttl(key);
    logger.info("unexpired otp exists", { email });
    throw new RouteError(errors.OTP_ALREADY_SENT(Math.max(ttl, 1)), 429);
  }

  // await sendOtpEmail(email, code);
  logger.info("otp sent", { email });
}

async function consumeOtp(email: string, code: string): Promise<void> {
  const key = redisKeys.otpAuthKey(email);

  const otp = await getItemByKey(key);
  if (!otp || otp !== code) {
    logger.info("otp verification failed", { email });
    throw new RouteError(errors.OTP_INVALID);
  }

  //delete token here
  await deleteItem(key);
}

export async function verifyAuthOtp(
  email: string,
  code: string,
): Promise<VerifyOtpResponse> {
  logger.info("otp verification request", { email });

  let user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("Account does not exist", { email });
    throw new InternalError(errors.ACCOUNT_NOT_FOUND);
  }

  await consumeOtp(email, code);
  logger.info("otp verified and consumed", { email });

  if (!user.emailVerified) {
    user = await UserEntity.updateUser({ id: user.id }, { emailVerified: true });
  }

  let onboardingSteps: OnboardingStep[] = [];
  if (!user.role) {
    onboardingSteps = getPendingOnboardingSteps(user);
  }

  const { accessToken, refreshToken, refreshTokenExpiresAt } =
    await prepareLoginToken(user);
  return {
    user,
    onboardingSteps,
    accessToken,
    refreshToken,
    refreshTokenExpiresAt,
  };
}

export async function resendOtp(email: string): Promise<{ message: string }> {
  logger.info("otp resend request", { email });

  const user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("Account does not exist", { email });
    throw new InternalError(errors.ACCOUNT_NOT_FOUND);
  }

  await createOtp(email);
  return { message: "OTP code has been sent to your email" };
}
