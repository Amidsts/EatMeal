import { randomBytes } from "crypto";
import { IsNull } from "typeorm";
import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { UserStatus } from "controllers/users/types_users";
import { errors } from "utils/errors";
import { generateAccessToken, hashToken, revokeSessions } from "./util_auth";

const logger = createLogger(ModuleType.Controller, "AUTH");

export async function refreshToken(refreshTokenValue: string) {
  const refreshToken = await RefreshTokenEntity.findOne({
    where: { value: hashToken(refreshTokenValue) },
    relations: { session: true },
  });
  if (!refreshToken) {
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }
  await EnsureCanRefreshToken(refreshToken);

  const { token: newRefreshToken, tokenHash: newRefreshTokenHash } =
    generateRefreshToken();
  const session = refreshToken.session;

  const claimed = await RefreshTokenEntity.update(
    { id: refreshToken.id, usedAt: IsNull() },
    { usedAt: () => "now()" },
  );
  if (claimed.affected !== 1) {
    logger.warn("refresh token claimed concurrently, revoking session", {
      sessionId: session.id,
    });
    await revokeSessions(
      { id: session.id },
      SessionRevokeReason.REUSE_DETECTED,
    );
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  await RefreshTokenEntity.insert({
    value: newRefreshTokenHash,
    sessionId: session.id,
  });
  await SessionEntity.update({ id: session.id }, { lastUsedAt: new Date() });

  logger.info("refresh token rotated", { sessionId: session.id });
  return {
    accessToken: await generateAccessToken({
      data: { userId: session.userId, sessionId: session.id },
    }),
    refreshToken: newRefreshToken,
    refreshTokenExpiresAt: session.expiresAt,
    platform: session.platform,
  };
}

export function generateRefreshToken() {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);

  return { token, tokenHash };
}

async function EnsureCanRefreshToken(refreshToken: RefreshTokenEntity) {
  const session = refreshToken.session;
  if (refreshToken.usedAt) {
    await revokeSessions(
      { id: refreshToken.sessionId },
      SessionRevokeReason.REUSE_DETECTED,
    );
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }
  if (!session || session.revokedAt) {
    //set refreshToken usedAt to now
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  if (session.expiresAt <= new Date()) {
    await revokeSessions({ id: session.id }, SessionRevokeReason.EXPIRED);
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }

  const user = await UserEntity.findOneBy({ id: session.userId });
  if (!user || user.status === UserStatus.DEACTIVATED) {
    await revokeSessions({ id: session.id }, SessionRevokeReason.DEACTIVATED);
    throw new RouteError(errors.SESSION_EXPIRED, 401);
  }
}
