import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { createOtp } from "controllers/otp";
import { verifyGoogleToken } from "configs/googleAuthLibrary";
import { AuthEntity, LoginOption } from "models/auth/auth.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  prepareLoginToken,
  revokeSession,
  revokeSessionForRefreshToken,
} from "./util_auth";
import { errors } from "utils/errors";
// import { sendOtpEmail } from "configs/mailgun/emailTemplates";

const logger = createLogger(ModuleType.Controller, "AUTH");

export async function emailSignUp(email: string) {
  logger.info("email signup request", { email });

  let user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("creating new user...", { email });

    try {
      user = await UserEntity.createUser({ email });
      await AuthEntity.createAuth({
        userId: user.id,
      });
    } catch (error) {
      logger.error("error creating a user account", error);
      throw error;
    }
  }

  const otp = await createOtp(email);
  // await sendOtpEmail(email, otp.code);

  logger.info("otp sent to email", { email, otp });
  return;
}

export async function emailLogin(email: string) {
  logger.info("email login request", { email });
  const user = await UserEntity.findOneBy({ email });

  if (!user) {
    const error = new RouteError("Account does not exist");
    logger.info("Account does not exist", { email, error });

    throw error;
  }

  const otp = await createOtp(email);
  // await sendOtpEmail(email, otp.code);

  logger.info("otp sent to email", { email, otp });
}

export async function googleAuth(googleToken: string) {
  logger.info("google auth request", { googleToken });
  const { email } = await verifyGoogleToken(googleToken);

  logger.info("email signup request", { email });

  let user = await UserEntity.findOneBy({ email });
  if (!user) {
    logger.info("creating new user...", { email });
    user = await UserEntity.createUser({ email });
    await AuthEntity.createAuth({ userId: user.id });
  }

  if (!user.isComplete) {
    return { user };
  }

  return completedUserLoginResponse(user, LoginOption.GOOGLE);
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

export async function completedUserLoginResponse(
  user: UserEntity,
  lastLoginOption?: LoginOption,
) {
  logger.info("generating login response for completed user", {
    userId: user.id,
  });

  const { accessToken, refreshToken } =
    await prepareLoginToken(user);

  await AuthEntity.updateAuth({ userId: user.id }, { lastLoginOption });

  return {
    accessToken,
    refreshToken,
    user,
    lastLoginOption,
  };
}

// export async function appleAuth({
//   appleIdToken,
//   code,
// }: {
//   appleIdToken: string;
//   code: string;
// }) {
//   const clientSecret = generateAppleClientSecret();

//   const tokenResponse = await axiosApi(
//     "https://appleid.apple.com/auth/token",
//     "post",
//     { headers: { "Content-Type": "application/x-www-form-urlencoded" } },
//     {
//       grant_type: "authorization_code",
//       code,
//       redirect_uri: REDIRECT_URI, //route after successful sign-in
//       client_id: CLIENT_ID,
//       client_secret: clientSecret,
//     },
//   );

//   const { access_token, id_token, refresh_token } = tokenResponse.data;

//   // id_token is a JWT containing user's Apple ID info
//   // You can verify it using jsonwebtoken library
//   // Example:
//   const decoded = jwt.decode(id_token);
//   console.log(decoded); // contains sub (user id), email, etc.
// }
