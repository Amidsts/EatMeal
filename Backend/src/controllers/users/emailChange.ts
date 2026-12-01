import { RouteError } from "configs/errors";
import { sendEmailChangedNotice } from "configs/mailgun/emailTemplates";
import { verifyOtp, sendOtp, OtpPurpose } from "controllers/otp";
import { getUser } from "controllers/auth/util_auth";
import { AppDataSource } from "models/datasource";
import { UserEntity } from "models/users/users.entity";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "EMAIL_CHANGE");

function emailTaken() {
  return new RouteError(errors.ACCOUNT_EXISTS, 409);
}

async function assertEmailFree(email: string) {
  if (await UserEntity.exists({ where: { email } })) throw emailTaken();
}

export async function requestEmailChange(userId: string, newEmail: string) {
  logger.info("email change request", { userId });

  const user = await getUser(userId);
  if (user.email.toLowerCase() === newEmail.toLowerCase()) {
    throw new RouteError({ message: errors.EMAIL_CHANGE_SAME_EMAIL }, 422);
  }
  await assertEmailFree(newEmail);

  await sendOtp({
    purpose: OtpPurpose.EMAIL_CHANGE,
    sendTo: newEmail,
  });
}

export async function verifyEmailChange(
  userId: string,
  newEmail: string,
  code: string,
) {
  logger.info("email change verify request", { userId });

  await verifyOtp({
    purpose: OtpPurpose.EMAIL_CHANGE,
    sendTo: newEmail,
    code,
  });

  const user = await getUser(userId);
  const oldEmail = user.email;

  try {
    await AppDataSource.transaction(async (manager) => {
      await manager
        .getRepository(UserEntity)
        .update({ id: userId }, { email: newEmail });
      // TODO: emit account.email_changed via outbox once notifications are built (spec 02 §8, 07 §9)
    });
  } catch (error: any) {
    if (error?.code === "23505") throw emailTaken();
    throw error;
  }

  sendEmailChangedNotice(oldEmail, newEmail).catch((error) =>
    logger.error("email change notice failed", {
      userId,
      error: error?.message,
    }),
  );

  logger.info("email changed", { userId });
  return getUser(userId);
}
