import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { createOtp } from "controllers/otp";
import { verifyGoogleToken } from "configs/googleAuthLibrary";
import { generateToken } from "./util_auth";
import { AuthEntity, LoginOption } from "models/auth/auth.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { getUser, prepareLoginToken } from "utils";
import { sendOtpEmail } from "configs/mailgun/emailTemplates";
import { v4 as uuidv4 } from 'uuid'

const logger = createLogger(ModuleType.Controller, "AUTH");

export async function emailSignUp(email: string) {
  logger.info("email signup request", { email });

  let user = await UserEntity.findByParams({ email });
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
  await sendOtpEmail(email, otp.code);

  logger.info("otp sent to email", { email, otp });
  return { message: "OTP code has been sent to your email" };
}

export async function emailLogin(email: string) {
  logger.info("email login request", { email });
  const user = await UserEntity.findByParams({ email });

  if (!user) {
    const error = new RouteError("Account does not exist");
    logger.info("Account does not exist", { email, error });

    throw error;
  }

  const otp = await createOtp(email);
  await sendOtpEmail(email, otp.code);

  //TODO: remove otp from logs
  logger.info("otp sent to email", { email, otp });
  return { message: "OTP code has been sent to your email" };
}

export async function googleAuth({ googleToken }: { googleToken: string }) {
  logger.info("google auth request", { googleToken });
  const { email } = await verifyGoogleToken(googleToken);

  logger.info("email signup request", { email });

  let user = await UserEntity.findByParams({ email });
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

export async function refreshToken(userId: string) {
  logger.info("refresh token request", { userId });

  const user = await getUser(userId);

  const storedToken = await RefreshTokenEntity.findByParams({ userId });
  if (!storedToken || storedToken.revoked || storedToken.expiresAt < new Date()) {
    logger.info("refresh token invalid or expired", { userId });
    throw new RouteError("expired session. Please login again");
  }

  const accessToken = generateToken({
    data: { userId: user.id, role: user.role },
  });

  //rotate refresh token for better security
  const newRefreshToken = uuidv4()
  await RefreshTokenEntity.update(user.id, { refreshToken: newRefreshToken });

  return { accessToken };
}

export async function completedUserLoginResponse(
  user: UserEntity,
  lastLoginOption?: LoginOption,
) {
  logger.info("generating login response for completed user", {
    userId: user.id,
  });

  const { accessToken } = await prepareLoginToken(user);

  await AuthEntity.updateAuth(
    { userId: user.id },
    { lastLoginOption },
  );

  return {
    accessToken,
    ...user,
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
