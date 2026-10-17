import { Response } from "express";
import appConfig from "configs";

const REFRESH_TOKEN_COOKIE = "refreshToken";
const { refreshTokenTtlDays, isDev } = appConfig;

function setRefreshTokenCookie(res: Response, refreshToken: string) {
  const expiresAt = new Date(
    Date.now() + refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  );

  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: !isDev,
    sameSite: "strict",
    expires: expiresAt,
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
};

/** Sets the refresh token as an HTTP-only cookie and omits it from the body. */
export function applySessionResponse<T extends object>(
  res: Response,
  result: T & RefreshCookiePayload,
): T {
  if (!("refreshToken" in result)) {
    return result;
  }

  const { refreshToken, ...rest } = result;
  setRefreshTokenCookie(res, refreshToken as string);

  return rest as T;
}
