import "dotenv/config";

const { env } = process;

const isDev = env.NODE_ENV === "DEVELOPMENT";

const appConfig = {
  environment: env.NODE_ENV,
  port: env.PORT,
  isDev,
  databaseUri: env.DATABASE_URL || "",
  allowedOrigins: env.ALLOWED_ORIGINS?.split(",") || [],
  synchronizeOrm: env.SYNCHRONIZE_ORM || false,

  jwtAccessTokenSecret: requireJwtSecret(),
  jwtAccessTokenTtlInMinutes: minutesToTimespan(
    env.JWT_ACCESS_TOKEN_TTL_IN_MINUTES,
    15,
  ),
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

function requireJwtSecret(): string {
  const secret = env.JWT_ACCESS_TOKEN_SECRET;
  if (secret) return secret;
  if (isDev) return "wtAccessTokenSecret";
  throw new Error("JWT_ACCESS_TOKEN_SECRET must be set");
}

export function minutesToTimespan(
  value: string | undefined,
  fallback: number,
): string {
  const trimmed = value?.trim();
  if (!trimmed) return `${fallback}m`;
  return /^\d+$/.test(trimmed) ? `${trimmed}m` : trimmed;
}

export default appConfig;
