import { InternalError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "CONFIG");

const LOCAL_TTL_MS = 60 * 1000;
const REDIS_TTL_SECONDS = 5 * 60;
const LOCAL_CACHE_MAX_ENTRIES = 50;

type CachedValue = { value: unknown; expiresAt: number };
const localCache = new Map<string, CachedValue>();

async function readConfig(key: string): Promise<any> {
  const local = localCache.get(key);
  if (local && local.expiresAt > Date.now()) return local.value;

  if (localCache.size >= LOCAL_CACHE_MAX_ENTRIES) localCache.clear();

  const cacheKey = redisKeys.configKey(key);
  let value;

  let cached: string | null = null;
  try {
    cached = await redisClient.get(cacheKey);
  } catch (error) {
    logger.error("config cache read failed", { key, error });
  }
  if (cached !== null) {
    value = JSON.parse(cached);
  } else {
    const entry = await ConfigEntryEntity.findOneBy({ key });
    if (!entry) return;

    value = entry.value;
    try {
      await redisClient.set(
        cacheKey,
        JSON.stringify(value),
        "EX",
        REDIS_TTL_SECONDS,
      );
    } catch (error) {
      logger.error("config cache write failed", { key, error });
    }
  }

  localCache.set(key, { value, expiresAt: Date.now() + LOCAL_TTL_MS });
  return value;
}

function ensureConfigType<T>(
  key: string,
  value: unknown,
  expectedType: string,
  isValidType: (value: unknown) => value is T,
): T {
  if (isValidType(value)) return value;
  logger.error("config value has the wrong type", { key, expectedType, value });
  throw new InternalError(errors.CONFIG_VALUE_WRONG_TYPE(key, expectedType));
}

export async function getNumberConfig(
  key: string,
  defaultValue: number = 0,
): Promise<number> {
  const value = await readConfig(key);
  if (value === undefined) return defaultValue;
  return ensureConfigType(
    key,
    value,
    "number",
    (v): v is number => typeof v === "number",
  );
}

export async function getStringConfig(
  key: string,
  defaultValue: string = "",
): Promise<string> {
  const value = await readConfig(key);
  if (value === undefined) return defaultValue;
  return ensureConfigType(
    key,
    value,
    "string",
    (v): v is string => typeof v === "string",
  );
}

export async function getBooleanConfig(
  key: string,
  defaultValue: boolean = false,
): Promise<boolean> {
  const value = await readConfig(key);
  if (value === undefined) return defaultValue;
  return ensureConfigType(
    key,
    value,
    "boolean",
    (v): v is boolean => typeof v === "boolean",
  );
}

export async function getArrayConfig<T = any>(
  key: string,
  defaultValue: T[] = [],
): Promise<T[]> {
  const value = await readConfig(key);
  if (value === undefined) return defaultValue;
  return ensureConfigType(key, value, "array", (v): v is T[] =>
    Array.isArray(v),
  );
}

export function clearLocalConfigCache(key?: string) {
  if (key) localCache.delete(key);
  else localCache.clear();
}
