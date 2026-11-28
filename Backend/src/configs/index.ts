import "dotenv/config";
import { DEVELOPMENT, validateEnv } from "./validations.config";

const env = validateEnv(process.env);
const isDev = env.NODE_ENV === DEVELOPMENT;

const appConfig = {
  environment: env.NODE_ENV as string,
  port: env.PORT as number,
  isDev,
  databaseUri: (env.DATABASE_URL as string) || "",
  allowedOrigins: (env.ALLOWED_ORIGINS as string)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  synchronizeOrm: env.SYNCHRONIZE_ORM as boolean,

  jwtAccessTokenSecret: resolveJwtSecret(env),
  jwtAccessTokenTtlInMinutes: minutesToTimespan(
    env.JWT_ACCESS_TOKEN_TTL_IN_MINUTES,
    15,
  ),
  refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS as number,

  mailgunApiKey: env.MAILGUN_API_KEY as string,
  mailgunDomain: env.MAILGUN_DOMAIN as string,
  appEmail: env.MAILGUN_APP_FROM_EMAIL as string,
  mailgunBaseUrl: env.MAILGUN_BASE_URL as string,

  redisUrl: env.REDIS_URL as string,
  otpTtlSeconds: env.OTP_TTL_SECONDS as number,
  adminSeedEmail: env.ADMIN_SEED_EMAIL as string,

  paystackSecretKey: (env.PAYSTACK_SECRET_KEY as string) || "",
  paystackPreferredBank: env.PAYSTACK_PREFERRED_BANK as string,

  otel: {
    enabled: env.OTEL_ENABLED as boolean,
    endpoint: (env.OTEL_EXPORTER_OTLP_ENDPOINT as string) || undefined,
    serviceName: env.OTEL_SERVICE_NAME as string,
  },
};

export function resolveJwtSecret(env: Record<string, any>): string {
  if (env.JWT_ACCESS_TOKEN_SECRET) return env.JWT_ACCESS_TOKEN_SECRET;
  if (env.NODE_ENV === DEVELOPMENT) return "hjsccessTokenSecret";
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
