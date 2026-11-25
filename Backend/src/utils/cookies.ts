import { Response } from "express";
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

type RefreshCookiePayload = {
  refreshToken?: string;
  refreshTokenExpiresAt: Date;
};

/** Sets the refresh token as an HTTP-only cookie and omits it from the body. */
export function applySessionResponse<T extends object>(
  res: Response,
  result: T & RefreshCookiePayload,
): T {
  if (!("refreshToken" in result)) {
    return result;
  }

  const { refreshToken, refreshTokenExpiresAt, ...rest } = result;
  setRefreshTokenCookie(res, refreshToken as string, refreshTokenExpiresAt);

  return rest as T;
}
