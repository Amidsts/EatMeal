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
  mailgunApiKey: env.MAILGUN_API_KEY as string,
  mailgunDomain: env.MAILGUN_DOMAIN as string,
  appEmail: env.MAILGUN_APP_FROM_EMAIL as string,
  mailgunBaseUrl: env.MAILGUN_BASE_URL as string,

  redisUrl: env.REDIS_URL as string,
  adminSeedEmail: env.ADMIN_SEED_EMAIL as string,
  adminSeedPhone: env.ADMIN_SEED_PHONE as string,
  webAppUrl: (env.WEB_APP_URL as string).replace(/\/+$/, ""),

  paystackSecretKey: (env.PAYSTACK_SECRET_KEY as string) || "",
  paystackPreferredBank: env.PAYSTACK_PREFERRED_BANK as string,

  gcs: {
    bucket: (env.GCS_BUCKET as string) || "",
    projectId: (env.GCS_PROJECT_ID as string) || "",
    credentialsJson: (env.GCS_CREDENTIALS_JSON as string) || "",
  },
  kycMaxUploadBytes: env.KYC_MAX_UPLOAD_BYTES as number,
  kycEncryptionKey: resolveDevSecret(
    env,
    "KYC_ENCRYPTION_KEY",
    // 32 zero bytes, dev/test only
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  ),

  didit: {
    baseUrl: (env.DIDIT_BASE_URL as string).replace(/\/+$/, ""),
    apiKey: (env.DIDIT_API_KEY as string) || "",
    workflowId: (env.DIDIT_WORKFLOW_ID as string) || "",
    webhookSecret: (env.DIDIT_WEBHOOK_SECRET as string) || "",
    callbackUrl: (env.DIDIT_CALLBACK_URL as string) || "",
    mediaHosts: (env.DIDIT_MEDIA_HOSTS as string)
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  },

  googleMapsApiKey: (env.GOOGLE_MAPS_API_KEY as string) || "",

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

export function resolveDevSecret(
  env: Record<string, any>,
  name: string,
  devFallback: string,
): string {
  if (env[name]) return env[name];
  if (env.NODE_ENV === DEVELOPMENT) return devFallback;
  throw new Error(`${name} must be set`);
}

export default appConfig;
