import { createHash } from "crypto";
import jwt from "jsonwebtoken";
import {
  ClientPlatform,
  JwtTokenAudience,
  JwtTokenPayload,
  UserRole,
} from "controllers/users/types_users";
import appConfig from "configs";
import { IToken } from "utils/types";
import { InternalError, RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { errors } from "utils/errors";
import { UserEntity } from "models/users/users.entity";
import { CustomerProfileEntity } from "models/customerProfile/customer_profile.entity";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import {
  SessionDevice,
  SessionRevokeReason,
} from "models/session/session.types";
import { In, IsNull } from "typeorm";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { generateRefreshToken } from "./refreshToken";

const { jwtAccessTokenSecret } = appConfig;

const JWT_ISSUER = "eatMeal";

export async function generateAccessToken({
  data,
  audience = JwtTokenAudience.WEB_USERS,
  secret = jwtAccessTokenSecret,
}: JwtTokenPayload): Promise<string> {
  const expiresIn = await getNumberConfig(
    ConfigKeys.AUTH_ACCESS_TOKEN_TTL_SECONDS,
    15 * 60,
  );
  return jwt.sign(data, secret, {
    algorithm: "HS256",
    expiresIn: expiresIn as any,
    issuer: JWT_ISSUER,
    audience,
  });
}

export function verifyToken({
  token,
  secret = jwtAccessTokenSecret,
  audience = JwtTokenAudience.WEB_USERS,
}: {
  token: string;
  secret?: string;
  audience?: JwtTokenAudience;
}): IToken {
  return jwt.verify(token, secret, {
    algorithms: ["HS256"],
    issuer: JWT_ISSUER,
    audience,
  }) as IToken;
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getUser(userId: string) {
  const user = await UserEntity.findOneBy({ id: userId });
  if (!user) {
    throw new InternalError(errors.ACCOUNT_NOT_FOUND);
  }
  return user;
}

export async function createUserProfile(userId: string, role: UserRole) {
  switch (role) {
    case UserRole.CUSTOMER:
      await CustomerProfileEntity.insert({ userId });
      break;
    case UserRole.COOK:
      await CookProfileEntity.insert({ userId });
      break;
    case UserRole.RIDER:
      await RiderProfileEntity.insert({ userId });
      break;
  }
}

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  platform: ClientPlatform;
};

export async function prepareLoginToken(
  user: UserEntity,
  device: SessionDevice,
): Promise<SessionTokens> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `auth:login:${user.id}`,
  );
  if (lockExists) {
    throw new RouteError({ message: errors.AUTH_LOGIN_IN_PROGRESS }, 409);
  }

  try {
    const { token: newRefreshToken, tokenHash } = generateRefreshToken();
    const sessionTtlDays = await getNumberConfig(
      ConfigKeys.AUTH_SESSION_TTL_DAYS,
      30,
    );
    const expiresAt = new Date(
      Date.now() + sessionTtlDays * 24 * 60 * 60 * 1000,
    );

    await revokeSessions({ userId: user.id }, SessionRevokeReason.REPLACED);
    const session = await SessionEntity.save({
      userId: user.id,
      deviceId: device?.deviceId,
      deviceName: device?.deviceName,
      platform: device?.platform as ClientPlatform,
      appVersion: device?.appVersion,
      ipAddress: device?.ipAddress,
      userAgent: device?.userAgent,
      expiresAt,
      lastUsedAt: new Date(),
    });
    await RefreshTokenEntity.save({
      value: tokenHash,
      sessionId: session.id,
    });

    return {
      accessToken: await generateAccessToken({
        data: { userId: user.id, sessionId: session.id },
      }),
      refreshToken: newRefreshToken,
      refreshTokenExpiresAt: session.expiresAt,
      platform: session.platform,
    };
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function revokeSessions(
  criteria: { userId?: string; id?: string },
  reason: SessionRevokeReason,
) {
  const value = "userId" in criteria ? criteria.userId : criteria.id;
  if (!value)
    throw new InternalError("cannot revoke session with invalid criteria");

  const result = await SessionEntity.createQueryBuilder()
    .update()
    .set({ revokedAt: () => "now()", revokeReason: reason })
    .where({ ...criteria, revokedAt: IsNull() })
    .returning(["id"])
    .execute();

  const rows: { id: string }[] = result.raw;
  if (!rows.length) return;

  const ids = rows.map((row) => row.id);
  await RefreshTokenEntity.update(
    { sessionId: In(ids), usedAt: IsNull() },
    { usedAt: () => "now()" },
  );
}

export async function isSessionRevoked(sessionId: string): Promise<boolean> {
  const session = await SessionEntity.findOne({
    select: { id: true, revokedAt: true },
    where: { id: sessionId },
  });
  return !session || session.revokedAt !== null;
}
