import Joi from "joi";

export const DEVELOPMENT = "DEVELOPMENT";
export const TEST = "TEST";

// Required outside DEVELOPMENT and TEST; optional locally.
const requiredOutsideLocal = (schema: Joi.Schema) =>
  schema.when("NODE_ENV", {
    is: Joi.valid(DEVELOPMENT, TEST),
    then: Joi.optional().allow(""),
    otherwise: Joi.required(),
  });

const envSchema = Joi.object({
  NODE_ENV: Joi.string().required(),
  PORT: Joi.number().port().default(3000),
  DATABASE_URL: Joi.string().when("NODE_ENV", {
    is: TEST,
    then: Joi.optional().allow(""),
    otherwise: Joi.required(),
  }),
  ALLOWED_ORIGINS: Joi.string().allow("").default(""),
  SYNCHRONIZE_ORM: Joi.boolean().default(false),

  // HS256 shared secret; DEVELOPMENT falls back to a fixed dev secret.
  JWT_ACCESS_TOKEN_SECRET: Joi.string().when("NODE_ENV", {
    is: DEVELOPMENT,
    then: Joi.optional().allow(""),
    otherwise: Joi.required(),
  }),

  MAILGUN_API_KEY: requiredOutsideLocal(Joi.string()),
  MAILGUN_DOMAIN: requiredOutsideLocal(Joi.string()),
  MAILGUN_APP_FROM_EMAIL: requiredOutsideLocal(Joi.string()),
  MAILGUN_BASE_URL: requiredOutsideLocal(Joi.string()),

  REDIS_URL: Joi.string().default("redis://localhost:6379"),
  ADMIN_SEED_EMAIL: Joi.string().allow("").default(""),
  ADMIN_SEED_PHONE: Joi.string().allow("").default(""),
  WEB_APP_URL: Joi.string().allow("").default("http://localhost:3001"),

  PAYSTACK_SECRET_KEY: requiredOutsideLocal(Joi.string()),
  PAYSTACK_PREFERRED_BANK: Joi.string().default("test-bank"),

  GCS_BUCKET: requiredOutsideLocal(Joi.string()),
  GCS_PROJECT_ID: requiredOutsideLocal(Joi.string()),
  GCS_CREDENTIALS_JSON: requiredOutsideLocal(Joi.string()),

  KYC_MAX_UPLOAD_BYTES: Joi.number()
    .integer()
    .min(1)
    .default(10 * 1024 * 1024),
  KYC_ENCRYPTION_KEY: Joi.string().when("NODE_ENV", {
    is: Joi.valid(DEVELOPMENT, TEST),
    then: Joi.optional().allow(""),
    otherwise: Joi.required(),
  }),

  DIDIT_BASE_URL: Joi.string().default("https://verification.didit.me"),
  DIDIT_API_KEY: requiredOutsideLocal(Joi.string()),
  DIDIT_WORKFLOW_ID: requiredOutsideLocal(Joi.string()),
  DIDIT_WEBHOOK_SECRET: requiredOutsideLocal(Joi.string()),
  DIDIT_CALLBACK_URL: requiredOutsideLocal(Joi.string()),
  DIDIT_MEDIA_HOSTS: Joi.string().allow("").default(""),

  OTEL_ENABLED: Joi.boolean().default(false),
  OTEL_EXPORTER_OTLP_ENDPOINT: Joi.string().allow("").optional(),
  OTEL_SERVICE_NAME: Joi.string().default("eatmeal-api"),

  GOOGLE_MAPS_API_KEY: requiredOutsideLocal(Joi.string()),
}).unknown(true);

export function validateEnv(source: NodeJS.ProcessEnv): Record<string, any> {
  const { error, value } = envSchema.validate(source, {
    abortEarly: false,
    convert: true,
  });
  if (error) {
    const message = error.details.map((d) => d.message).join(", ");
    throw new Error(`Invalid environment configuration: ${message}`);
  }
  return value;
}
