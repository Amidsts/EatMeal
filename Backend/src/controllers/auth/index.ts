import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { verifyOtp, sendOtp, OtpPurpose } from "controllers/otp";
import {
  SessionDevice,
  SessionRevokeReason,
} from "models/session/session.types";
import { IsNull } from "typeorm";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { Currency } from "utils/types";
import {
  createUserProfile,
  getUser,
  prepareLoginToken,
  revokeSessions,
} from "./util_auth";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "AUTH");

export async function signUp({
  firstName,
  lastName,
  email,
  phoneNumber,
}: {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
}) {
  logger.info("signup request", { email, firstName, lastName });

  const existing = await UserEntity.findOneBy({ email });
  if (existing) {
    throw new RouteError(errors.ACCOUNT_EXISTS, 409);
  }

  await UserEntity.createUser({ firstName, lastName, email, phoneNumber });

  await sendOtp({ purpose: OtpPurpose.AUTH, sendTo: email });
}

export async function signIn(email: string): Promise<void> {
  logger.info("signin request", { email });

  const user = await UserEntity.findOneBy({ email });
  if (!user) {
    throw new RouteError({ message: errors.ACCOUNT_NOT_FOUND }, 404);
  }
  if (user.status === UserStatus.DEACTIVATED) {
    throw new RouteError(errors.AUTH_ACCOUNT_DEACTIVATED, 403);
  }
  sendOtp({ purpose: OtpPurpose.AUTH, sendTo: email }).catch((error) =>
    logger.info("otp not sent", {
      email,
      error: error?.message,
    }),
  );
}

export async function verifyAuthOtp({
  email,
  code,
  device,
}: {
  email: string;
  code: string;
  device: SessionDevice;
}) {
  logger.info("auth otp verify request", { email });

  const user = await UserEntity.findOneBy({ email });
  if (!user) {
    throw new RouteError(errors.OTP_INVALID, 400);
  }

  if (user.status === UserStatus.DEACTIVATED) {
    throw new RouteError(errors.AUTH_ACCOUNT_DEACTIVATED, 403);
  }

  await verifyOtp({ purpose: OtpPurpose.AUTH, sendTo: email, code });
  if (user.status === UserStatus.EMAIL_UNVERIFIED) {
    await UserEntity.update(
      { id: user.id, status: UserStatus.EMAIL_UNVERIFIED },
      {
        status: UserStatus.ROLE_PENDING,
        emailVerifiedAt: new Date(),
      },
    );
  }

  const tokens = await prepareLoginToken(user, device);
  return { user, ...tokens };
}

export async function resendOtp(email: string): Promise<void> {
  logger.info("otp resend request", { email });
  return signIn(email);
}

export async function selectRole({
  userId,
  role,
}: {
  userId: string;
  role: UserRole;
}) {
  logger.info("role selection request", { userId, role });

  if (![UserRole.COOK, UserRole.CUSTOMER, UserRole.RIDER].includes(role)) {
    throw new RouteError(errors.ONBOARDING_ROLE_NOT_ALLOWED, 422);
  }

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `onboarding:select_role:${userId}`,
  );
  if (lockExists) {
    throw new RouteError(
      { message: errors.ONBOARDING_ROLE_SELECTION_IN_PROGRESS },
      409,
    );
  }

  try {
    const user = await getUser(userId);
    if (user.role || user.status !== UserStatus.ROLE_PENDING) {
      logger.info("role already set", { userId, status: user.status });
      throw new RouteError(errors.ONBOARDING_ROLE_ALREADY_SET, 409);
    }

    const nextStatus =
      role === UserRole.CUSTOMER
        ? UserStatus.ACTIVE
        : UserStatus.PENDING_VERIFICATION;
    const now = new Date();

    const updated = await UserEntity.update(
      { id: userId, status: UserStatus.ROLE_PENDING, role: IsNull() },
      {
        role: role,
        status: nextStatus,
        ...(nextStatus === UserStatus.ACTIVE ? { activatedAt: now } : {}),
      },
    );
    if (updated.affected !== 1) {
      throw new RouteError(errors.ONBOARDING_ROLE_ALREADY_SET, 409);
    }

    await createUserProfile(userId, role);

    await AccountBalanceEntity.createUserAccountBalance({
      userId,
      currency: Currency.NGN,
    });

    // TODO: emit account.role_selected / account.activated via outbox once notifications are built
  } finally {
    await releaseRedlock(acquiredRedlock);
  }

  const user = await getUser(userId);
  return { user };
}

export async function signOut(sessionId: string) {
  await revokeSessions({ id: sessionId }, SessionRevokeReason.SIGNOUT);
  logger.info("session revoked on signout", { sessionId });
}
