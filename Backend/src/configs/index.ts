import "dotenv/config";

const { env } = process;

const appConfig = {
  environment: env.NODE_ENV,
  port: env.PORT,
  isDev: env.NODE_ENV === "DEVELOPMENT",
  databaseUri: env.DATABASE_URL || "",
  allowedOrigins: env.ALLOWED_ORIGINS?.split(",") || [],
  synchronizeOrm: env.SYNCHRONIZE_ORM || false,

  jwtAccessTokenSecret: env.JWT_ACCESS_TOKEN_SECRET || "",
  jwtAccessTokenTtlInMinutes: env.JWT_ACCESS_TOKEN_TTL_IN_MINUTES || "15", //15m = 15 minutes in prod
  jwtRefreshTokenSecret: env.JWT_REFRESH_TOKEN_SECRET || "",
  refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS) || 30,

  mailgunApiKey: env.MAILGUN_API_KEY,
  mailgunDomain: env.MAILGUN_DOMAIN,
  appEmail: env.MAILGUN_APP_FROM_EMAIL,
  mailgunBaseUrl: env.MAILGUN_BASE_URL,

  cloudinaryCloudName: env.CLOUDINARY_CLOUD_NAME,
  cloudinaryApiKey: env.CLOUDINARY_API_KEY,
  cloudinaryApiSecret: env.CLOUDINARY_API_SECRET,
  redisUrl: env.REDIS_URL || "redis://localhost:6379",
  otpTtlSeconds: Number(env.OTP_TTL_SECONDS) || 3600,

  paystackSecretKey: env.PAYSTACK_SECRET_KEY || "",
  // "test-bank" is required when using a Paystack test secret key; switch to a
  // real provider slug (e.g. "wema-bank") via env once live.
  paystackPreferredBank: env.PAYSTACK_PREFERRED_BANK || "test-bank",

  //these hasn't been added to .env file yet
  googleOAuthClientId: env.GOOGLE_OAUTH_CLIENT_ID || "",
};

export default appConfig;
