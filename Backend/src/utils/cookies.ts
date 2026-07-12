import { Response } from "express";
import appConfig from "configs";

const REFRESH_TOKEN_COOKIE = "refreshToken";

export function setRefreshTokenCookie(
  res: Response,
  refreshToken: string,
  expiresAt: Date,
) {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: !appConfig.isDev,
    sameSite: "strict",
    expires: expiresAt,
  });
}

export function clearRefreshTokenCookie(res: Response) {
  res.clearCookie(REFRESH_TOKEN_COOKIE, {
    httpOnly: true,
    secure: !appConfig.isDev,
    sameSite: "strict",
  });
}

/**
 * Sets the refresh token as an httpOnly cookie (never in the JSON body) and
 * returns the response payload with the raw token stripped out.
 */
export function applyLoginResponse<T extends object>(res: Response, result: T): T {
  if (!("refreshToken" in result) || !("refreshTokenExpiresAt" in result)) {
    return result;
  }

  const { refreshToken, refreshTokenExpiresAt, ...rest } = result as T & {
    refreshToken?: string;
    refreshTokenExpiresAt?: Date;
  };

  if (refreshToken && refreshTokenExpiresAt) {
    setRefreshTokenCookie(res, refreshToken, refreshTokenExpiresAt);
  }

  return rest as T;
}
