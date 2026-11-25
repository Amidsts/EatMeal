import "dotenv/config";

const { env } = process;

const appConfig = {
  environment: env.NODE_ENV,
  port: env.PORT,
  isDev: env.NODE_ENV === "DEVELOPMENT",
  databaseUri: env.DATABASE_URL || "",
  allowedOrigins: env.ALLOWED_ORIGINS?.split(",") || [],
  synchronizeOrm: env.SYNCHRONIZE_ORM || false,

  jwtAccessTokenSecret: env.JWT_ACCESS_TOKEN_SECRET || "wtAccessTokenSecret",
  jwtAccessTokenTtlInMinutes: env.JWT_ACCESS_TOKEN_TTL_IN_MINUTES || "15m", //15m = 15 minutes in prod
  refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS) || 30,
  mailgunApiKey: env.MAILGUN_API_KEY,
  mailgunDomain: env.MAILGUN_DOMAIN,
  appEmail: env.MAILGUN_APP_FROM_EMAIL,
  mailgunBaseUrl: env.MAILGUN_BASE_URL,

  redisUrl: env.REDIS_URL || "redis://localhost:6379",
  otpTtlSeconds: Number(env.OTP_TTL_SECONDS) || 300,
  adminSeedEmail: env.ADMIN_SEED_EMAIL || "",

  paystackSecretKey: env.PAYSTACK_SECRET_KEY || "",
  paystackPreferredBank: env.PAYSTACK_PREFERRED_BANK || "test-bank",
};

export default appConfig;
