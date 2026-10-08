import jwt from "jsonwebtoken";
import {
  JwtTokenAudience,
  JwtTokenPayload,
} from "controllers/users/types_users";
import appConfig from "configs";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { IToken } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";
import { InternalError } from "configs/errors";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";

const logger = createLogger(ModuleType.Util, "AUTH");

const {
  jwtAccessTokenTtlInMinutes,
  jwtAccessTokenSecret,
  jwtRefreshTokenSecret,
  refreshTokenTtlDays,
} = appConfig;

export function generateToken({
  data,
  expiresIn = jwtAccessTokenTtlInMinutes,
  audience = JwtTokenAudience.WEB_USER,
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
    const decoded = jwt.verify(token, secret, options) as IToken;

    return decoded;
  } catch (err: any) {
    logger.error("error validating jwt token", { err });

    if (err.name) {
      if (err.name === "JsonWebTokenError") {
        logger.error("invalid jwt token", { error: err });
        throw err({ message: "invalid token" });
      } else if (err.name === "TokenExpiredError") {
        logger.error("jwt token expired", { error: err });
        throw err({ message: "authentication expired" });
      }
    }
    throw err({ message: err.message || "Authentication error" });
  }
}

export function generateRefreshToken(data: JwtTokenPayload["data"]) {
  const tokenId = uuidv4();

  const token = generateToken({
    data: { ...data, tokenId },
    expiresIn: `${refreshTokenTtlDays}d`,
    audience: JwtTokenAudience.REFRESH_TOKEN,
    secret: jwtRefreshTokenSecret,
  });

  return { token, tokenId };
}

// decodeRefreshToken
export function verifyRefreshToken(token: string): IToken {
  const decoded = verifyToken({
    token,
    secret: jwtRefreshTokenSecret,
    options: { audience: JwtTokenAudience.REFRESH_TOKEN },
  });

  return decoded;
}

export function generateAccessToken(payload: IToken) {
  return generateToken({ data: payload });
}

export async function getUser(userId: string) {
  const user = await UserEntity.findOneBy({ id: userId });
  if (!user) {
    throw new InternalError("Account not found");
  }
  return user;
}

export async function prepareLoginToken({
  user,
  refreshTokenExpiry,
  refreshToken,
}: {
  user: UserEntity;
  refreshTokenExpiry?: Date;
  refreshToken?: string;
}) {
  const accessToken = generateAccessToken({ userId: user.id, role: user.role });

  const { token: newRefreshToken, tokenId } = generateRefreshToken({
    userId: user.id,
    role: user.role,
  });

  let expiresAt: Date;

  if (!refreshTokenExpiry) {
    expiresAt = new Date(
      Date.now() + appConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );
  }

  await RefreshTokenEntity.upsertToken(
    { userId: user.id, refreshToken },
    {
      refreshToken: tokenId,
      expiresAt: expiresAt || refreshTokenExpiry,
    },
  );

  return {
    accessToken,
    refreshToken: newRefreshToken,
    refreshTokenExpiresAt: expiresAt,
  };
}

export function generateAppleClientSecret() {
  const privateKey = fs.readFileSync("./AuthKey_XXXXXXXXXX.p8"); // your .p8 file
  const teamId = "YOUR_TEAM_ID";
  const clientId = "YOUR_SERVICE_ID"; // your Service ID
  const keyId = "YOUR_KEY_ID"; // Key ID from Apple

  const token = jwt.sign({}, privateKey, {
    algorithm: "ES256",
    expiresIn: "24h",
    issuer: teamId,
    audience: "https://appleid.apple.com",
    subject: clientId,
    keyid: keyId,
  });

  return token;
}
