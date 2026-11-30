import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { createOtp } from "controllers/otp";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { AppDataSource } from "models/datasource";
import { IsNull } from "typeorm";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  revokeActiveSessions,
  revokeSessionForRefreshToken,
} from "./util_auth";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "AUTH");

export async function emailSignUp({
  firstName,
  lastName,
  email,
  phone,
}: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}) {
  logger.info("email signup request", { email });

  const existing = await UserEntity.findOneBy({ email });
  if (existing) {
    logger.info("signup rejected, account exists", { email });
    throw new RouteError(errors.ACCOUNT_EXISTS, 401);
  }

  try {
    await UserEntity.createUser({ firstName, lastName, email, phone });
  } catch (error: any) {
    if (error?.code === "23505") {
      logger.info("signup rejected, concurrent signup", { email });
      throw new RouteError(errors.ACCOUNT_EXISTS, 401);
    }
    throw error;
  }

  await createOtp(email);
}

export async function emailLogin(email: string) {
  logger.info("email login request", { email });

  const user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("Account does not exist", { email });
    throw new RouteError(errors.INVALID_CREDENTIAL, 401);
  }

  //verify user is ACtive, if user is not active throw
  //create a reuseable function that throw for suspended user, throw for Deactivated account and use everywhere these check are done

  await createOtp(email);
  return "We've sent an OTP to this email";
}

export async function refreshToken(refreshTokenValue: string) {
  const tokenHash = hashToken(refreshTokenValue);
  const refreshToken = await RefreshTokenEntity.findOne({
    where: { value: tokenHash },
    relations: { session: true },
  });

  const session = refreshToken?.session;
  if (!session || session.revoked) {
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  if (refreshToken.usedAt || session.expiresAt <= new Date()) {
    await revokeActiveSessions({ id: session.id });
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  const { token: newRefreshToken, tokenHash: newRefreshTokenHash } =
    generateRefreshToken();

  const rotated = await AppDataSource.transaction(async (manager) => {
    const repo = manager.getRepository(RefreshTokenEntity);
    const claimed = await repo.update(
      { id: refreshToken.id, usedAt: IsNull() },
      { usedAt: () => "now()" },
    );
    if (claimed.affected !== 1) return false;

    await repo.insert({ value: newRefreshTokenHash, sessionId: session.id });
    return true;
  });

  if (!rotated) {
    logger.warn("used refresh token presented, revoking session", {
      sessionId: session.id,
    });
    await revokeActiveSessions({ id: session.id });
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  const user = await UserEntity.findOneBy({ id: session.userId });
  if (!user) {
    await revokeActiveSessions({ id: session.id });
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  const accessToken = generateAccessToken({
    data: {
      userId: user.id,
      sessionId: session.id,
    },
  });

  logger.info("refresh token rotated", { sessionId: session.id });
  return {
    accessToken,
    newRefreshToken,
    refreshTokenExpiresAt: session.expiresAt,
  };
}

export async function logout(refreshToken: string) {
  await revokeSessionForRefreshToken(refreshToken);
  logger.info("session revoked on logout", {});
}

