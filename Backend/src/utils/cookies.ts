import { Request, Response } from "express";
import { ClientPlatform } from "controllers/users/types_users";
import appConfig from "configs";

const REFRESH_TOKEN_COOKIE = "refreshToken";
const { isDev } = appConfig;

function setRefreshTokenCookie(
  res: Response,
  refreshToken: string,
  refreshTokenExpiresAt: Date,
) {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: !isDev,
    sameSite: "strict",
    expires: refreshTokenExpiresAt,
  });
}

export function clearRefreshTokenCookie(res: Response) {
  res.clearCookie(REFRESH_TOKEN_COOKIE, {
    httpOnly: true,
    secure: !isDev,
    sameSite: "strict",
  });
}

type SessionPayload = {
  refreshToken?: string;
  refreshTokenExpiresAt: Date;
  platform?: string;
};

export function readRefreshToken(req: Request): string | undefined {
  return (
    (req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined) ||
    (req.body?.refreshToken as string | undefined)
  );
}

export function applySessionResponse<T extends object>(
  res: Response,
  result: T & SessionPayload,
): Omit<T, "platform"> {
  const { platform, ...rest } = result;
  if (!("refreshToken" in rest) || platform !== ClientPlatform.WEB) {
    return rest;
  }

  const { refreshToken, refreshTokenExpiresAt, ...body } = rest;
  setRefreshTokenCookie(res, refreshToken as string, refreshTokenExpiresAt);

  return body as unknown as Omit<T, "platform">;
}
