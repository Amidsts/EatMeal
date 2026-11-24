import { createHash, randomBytes } from "crypto";
import jwt from "jsonwebtoken";
import {
  JwtTokenAudience,
  JwtTokenPayload,
} from "controllers/users/types_users";
import appConfig from "configs";
import { IToken } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";
import { InternalError } from "configs/errors";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import { AppDataSource } from "models/datasource";
import { In } from "typeorm";

const logger = createLogger(ModuleType.Util, "AUTH");

const {
  jwtAccessTokenTtlInMinutes,
  jwtAccessTokenSecret,
  refreshTokenTtlDays,
} = appConfig;

export function generateAccessToken({
  data,
  expiresIn = jwtAccessTokenTtlInMinutes,
  audience = JwtTokenAudience.WEB_USERS,
  secret = jwtAccessTokenSecret,
}: JwtTokenPayload): string {
  return jwt.sign(data, secret, {
    expiresIn: expiresIn as any,
    issuer: `eatMeal`,
    audience,
  });
}

export function verifyToken({
  token,
  secret = jwtAccessTokenSecret,
  options,
}: {
  token: string;
  secret?: string;
  options?: jwt.VerifyOptions;
}): IToken {
  try {
    return jwt.verify(token, secret, options) as IToken;
  } catch (err: any) {
    logger.error("error validating jwt token", { err });
    throw err;
  }
}

export function generateRefreshToken() {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  return { token, tokenHash };
}

export async function getUser(userId: string) {
  const user = await UserEntity.findOneBy({ id: userId });
  if (!user) {
    throw new InternalError("Account not found");
  }
  return user;
}

export async function prepareLoginToken(user: UserEntity) {
  const { token: newRefreshToken, tokenHash } = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  );

  const session = await AppDataSource.transaction(async (manager) => {
    const result = await manager.getRepository(RefreshTokenEntity).insert({
      currentToken: tokenHash,
    });

    return await manager.getRepository(SessionEntity).save({
      userId: user.id,
      refreshTokenId: result.identifiers[0].id,
      expiresAt,
    });
  });

  const accessToken = generateAccessToken({
    data: {
      userId: user.id,
      role: user.role,
      sessionId: session.id,
    },
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
  };
}

export async function revokeSessionForRefreshToken(token: string) {
  if (!token) return;

  const tokenHash = hashToken(token);
  let refreshToken = await RefreshTokenEntity.findOne({
    where: { currentToken: tokenHash },
  });
  if (!refreshToken) return;

  const session = await SessionEntity.findOneBy({
    refreshTokenId: refreshToken.id,
  });
  if (!session) return;

  await revokeSession(session.id, refreshToken.id);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function revokeSession(
  sessionId: string,
  refreshTokenId?: string,
) {
  await SessionEntity.update({ id: sessionId }, { isActive: false });

  const id =
    refreshTokenId ??
    (await SessionEntity.findOneBy({ id: sessionId }))?.refreshTokenId;

  await RefreshTokenEntity.update({ id }, { revoked: true });
}

export async function revokeAllSessions(userId: string) {
  await AppDataSource.transaction(async (manager) => {
    const sessions = await manager
      .getRepository(SessionEntity)
      .find({ where: { userId, isActive: true } });
    if (!sessions.length) return;

    await manager
      .getRepository(SessionEntity)
      .update({ userId, isActive: true }, { isActive: false });
    await manager
      .getRepository(RefreshTokenEntity)
      .update({ id: In(sessions.map((s) => s.refreshTokenId)) }, { revoked: true });
  });
}
