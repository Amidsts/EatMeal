import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { createOtp } from "controllers/otp";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import { UserRole } from "controllers/users/types_users";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  revokeAllSessions,
  revokeSession,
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
    throw new RouteError(errors.ACCOUNT_EXISTS, 409);
  }

  await UserEntity.createUser({
    firstName,
    lastName,
    email,
    phone,
    role: UserRole.CUSTOMER,
  });

  await createOtp(email);
}

export async function emailLogin(email: string) {
  logger.info("email login request", { email });

  const user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("Account does not exist", { email });
    throw new RouteError(errors.ACCOUNT_NOT_FOUND, 404);
  }

  await createOtp(email);
}

export async function refreshToken(refreshTokenValue: string) {
  const tokenHash = hashToken(refreshTokenValue);
  const refreshToken = await RefreshTokenEntity.findOneBy({
    currentToken: tokenHash,
  });
  if (!refreshToken || refreshToken.revoked)
    throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);

  const session = await SessionEntity.findOneBy({
    refreshTokenId: refreshToken.id,
  });
  if (!session || !session.isActive)
    throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);

  if (session.expiresAt <= new Date()) {
    await revokeSession(session.id, refreshToken.id);
    throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);
  }

  const user = await UserEntity.findOneBy({ id: session.userId });
  if (!user) {
    await revokeSession(session.id, refreshToken.id);
    throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);
  }

  const { token: newRefreshToken, tokenHash: newRefreshTokenHash } =
    generateRefreshToken();
  const result = await RefreshTokenEntity.update(
    { id: refreshToken.id },
    {
      previousToken: tokenHash,
      currentToken: newRefreshTokenHash,
    },
  );
  if (result.affected !== 1)
    throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);

  const accessToken = generateAccessToken({
    data: {
      userId: user.id,
      role: user.role,
      sessionId: session.id,
    },
  });

  logger.info("refresh token rotated", {});
  return { accessToken, newRefreshToken, expiresAt: session.expiresAt };
}

export async function logout(refreshToken: string) {
  await revokeSessionForRefreshToken(refreshToken);
  logger.info("session revoked on logout", {});
}

export async function logoutAllSessions(userId: string) {
  await revokeAllSessions(userId);
  logger.info("all sessions revoked", { userId });
}
