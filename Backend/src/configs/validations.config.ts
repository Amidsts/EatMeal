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
  JWT_ACCESS_TOKEN_TTL_IN_MINUTES: Joi.string().allow("").optional(),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().positive().default(30),

  MAILGUN_API_KEY: requiredOutsideLocal(Joi.string()),
  MAILGUN_DOMAIN: requiredOutsideLocal(Joi.string()),
  MAILGUN_APP_FROM_EMAIL: requiredOutsideLocal(Joi.string()),
  MAILGUN_BASE_URL: requiredOutsideLocal(Joi.string()),

  REDIS_URL: Joi.string().default("redis://localhost:6379"),
  OTP_TTL_SECONDS: Joi.number().integer().positive().default(300),
  ADMIN_SEED_EMAIL: Joi.string().allow("").default(""),

  PAYSTACK_SECRET_KEY: requiredOutsideLocal(Joi.string()),
  PAYSTACK_PREFERRED_BANK: Joi.string().default("test-bank"),


  OTEL_ENABLED: Joi.boolean().default(false),
  OTEL_EXPORTER_OTLP_ENDPOINT: Joi.string().allow("").optional(),
  OTEL_SERVICE_NAME: Joi.string().default("eatmeal-api"),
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
