import { createHash, randomBytes } from "crypto";
import jwt from "jsonwebtoken";
import {
  JwtTokenAudience,
  JwtTokenPayload,
} from "controllers/users/types_users";
import appConfig from "configs";
import { IToken } from "utils/types";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import { AppDataSource } from "models/datasource";
import { EntityManager, In, IsNull } from "typeorm";

const {
  jwtAccessTokenTtlInMinutes,
  jwtAccessTokenSecret,
  refreshTokenTtlDays,
} = appConfig;

const JWT_ISSUER = "eatMeal";

export function generateAccessToken({
  data,
  expiresIn = jwtAccessTokenTtlInMinutes,
  audience = JwtTokenAudience.WEB_USERS,
  secret = jwtAccessTokenSecret,
}: JwtTokenPayload): string {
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
  options,
}: {
  token: string;
  secret?: string;
  audience?: JwtTokenAudience;
  options?: jwt.VerifyOptions;
}): IToken {
  return jwt.verify(token, secret, {
    ...options,
    algorithms: ["HS256"],
    issuer: JWT_ISSUER,
    audience,
  }) as IToken;
}

export function generateRefreshToken() {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  return { token, tokenHash };
}

export async function getUser(userId: string) {
  const user = await UserEntity.findOneBy({ id: userId });
  if (!user) {
    throw new RouteError(errors.ACCOUNT_NOT_FOUND, 404);
  }
  return user;
}

export async function prepareLoginToken(user: UserEntity) {
  const { token: newRefreshToken, tokenHash } = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  );

  const session = await AppDataSource.transaction(async (manager) => {
    // serialise concurrent logins for the same user
    await manager
      .getRepository(UserEntity)
      .createQueryBuilder("user")
      .setLock("pessimistic_write")
      .where("user.id = :id", { id: user.id })
      .getOne();

    await revokeActiveSessions({ userId: user.id }, manager);

    const session = await manager
      .getRepository(SessionEntity)
      .save({ userId: user.id, expiresAt });
    await manager
      .getRepository(RefreshTokenEntity)
      .save({ value: tokenHash, sessionId: session.id });

    return session;
  });

  const accessToken = generateAccessToken({
    data: {
      userId: user.id,
      sessionId: session.id,
    },
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
    refreshTokenExpiresAt: session.expiresAt,
  };
}

export async function revokeSessionForRefreshToken(token: string) {
  if (!token) return;

  const refreshToken = await RefreshTokenEntity.findOneBy({
    value: hashToken(token),
  });
  if (!refreshToken) return;

  await revokeActiveSessions({ id: refreshToken.sessionId });
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function revokeActiveSessions(
  criteria: { userId: string } | { id: string },
  manager?: EntityManager,
) {
  const value = "userId" in criteria ? criteria.userId : criteria.id;
  if (!value) return;

  if (!manager) {
    return AppDataSource.transaction((txManager) =>
      revokeActiveSessions(criteria, txManager),
    );
  }

  const sessionRepo = manager.getRepository(SessionEntity);

  const result = await sessionRepo
    .createQueryBuilder()
    .update()
    .set({ revoked: true })
    .where({ ...criteria, revoked: false })
    .returning(["id"])
    .execute();

  const sessionIds: string[] = result.raw.map((row: { id: string }) => row.id);
  if (!sessionIds.length) return;

  await manager.getRepository(RefreshTokenEntity).update(
    { sessionId: In(sessionIds), usedAt: IsNull() },
    { usedAt: () => "now()" },
  );
}
