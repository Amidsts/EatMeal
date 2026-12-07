import winston from "winston";

// Field names (case-insensitive, matched as substrings) whose values must
// never reach the logs in plain text.
const SENSITIVE_KEYS = [
  "password",
  "passcode",
  "pin",
  "otp",
  "secret",
  "token",
  "authorization",
  "apikey",
  "api_key",
  "cvv",
  "cvc",
  "cardnumber",
  "card_number",
  "accountnumber",
  "account_number",
  "bankaccount",
  "bvn",
  "nin",
  "ssn",
  "ledgerkey",
];

const REDACTED = "[REDACTED]";

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return SENSITIVE_KEYS.some((sensitive) => normalized.includes(sensitive));
}

function sanitize(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }

  if (seen.has(value as object)) {
    return "[CIRCULAR]";
  }
  seen.add(value as object);

  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, seen));
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      ...(sanitize(
        { ...(value as unknown as Record<string, unknown>) },
        seen,
      ) as Record<string, unknown>),
    };
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    result[key] = isSensitiveKey(key) ? REDACTED : sanitize(val, seen);
  }
  return result;
}

export enum ModuleType {
  Controller = "CONTROLLER",
  Service = "SERVICE",
  Model = "MODEL",
  Repository = "REPOSITORY",
  Route = "ROUTE",
  Util = "UTIL",
  Job = "JOB",
  Config = "CONFIG",
  Entry = "ENTRY",
  Middleware = "MIDDLEWARE",
}

function format(mod: ModuleType, feature: string, text: string): string {
  return `[${mod}:${feature}] ${text}`;
}
const logLevel = "info"; //NOTE: this should come from config file

const createLogger = (mod: ModuleType, feature: string) => {
  const levels = {
    emergency: 0,
    error: 1,
    warn: 2,
    info: 3,
    debug: 4,
  };

  const colors = {
    emergency: "red",
    error: "red",
    warn: "yellow",
    info: "green",
    debug: "gray",
  };

  winston.addColors(colors);

  const transports = [
    new winston.transports.Console({
      level: logLevel,
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
        winston.format.json()
      ),
    }),
  ];

  const logger = winston.createLogger({
    levels,
    silent: false,
    transports,
  });

  return {
    error(message, error?: any) {
      logger.error(format(mod, feature, message), {
        error: sanitize(error),
      });
    },
    warn(message, data) {
      logger.warn(format(mod, feature, message), {
        data: sanitize(data),
      });
    },
    info(message, data) {
      logger.info(format(mod, feature, message), {
        data: sanitize(data),
      });
    },
    debug(message, data) {
      logger.debug(format(mod, feature, message), {
        data: sanitize(data),
      });
    },
  };
};

// Reference Usage:
// const logger = createLogger( ModuleType.Controller, "AUTH" );
// logger.info("User created", { userId: 123 });

export default createLogger;
