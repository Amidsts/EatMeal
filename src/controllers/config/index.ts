import { InternalError, RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import {
  ConfigValue,
  ConfigValueType,
} from "models/configEntry/config_entry.types";
import { validate as isUuid } from "uuid";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { ConfigKeys } from "./configKeys";

const logger = createLogger(ModuleType.Controller, "CONFIG");

const LOCAL_TTL_MS = 60 * 1000;
const REDIS_TTL_SECONDS = 5 * 60;
const LOCAL_CACHE_MAX_ENTRIES = 50;

// Admin user-ID lists: a bad value here locks every admin out of the API.
const WHITELIST_KEYS: string[] = [
  ConfigKeys.CONFIG_WHITELISTED_ADMINS,
  ConfigKeys.WALLET_OPS_WHITELISTED_ADMINS,
  ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
];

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

async function invalidateConfig(key: string): Promise<void> {
  clearLocalConfigCache(key);
  try {
    await redisClient.del(redisKeys.configKey(key));
  } catch (error) {
    logger.error("config invalidation failed", { key, error });
  }
}

export function ensureConfigValue(
  entry: ConfigEntryEntity,
  value: unknown,
): asserts value is ConfigValue {
  const { key, valueType, minValue, maxValue } = entry;
  const valid = (() => {
    switch (valueType) {
      case ConfigValueType.NUMBER:
        return typeof value === "number" && Number.isFinite(value);
      case ConfigValueType.BOOLEAN:
        return typeof value === "boolean";
      case ConfigValueType.STRING:
        return typeof value === "string";
      case ConfigValueType.JSON:
        return (
          typeof value === "object" && value !== null && !Array.isArray(value)
        );
      case ConfigValueType.ARRAY:
        return Array.isArray(value);
      default:
        return false;
    }
  })();

  if (!valid) {
    throw new RouteError({ message: errors.CONFIG_VALUE_INVALID(key, valueType) }, 400);
  }

  if (WHITELIST_KEYS.includes(key)) {
    const validIds =
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((id) => typeof id === "string" && isUuid(id));
    if (!validIds) {
      throw new RouteError({ message: errors.CONFIG_WHITELIST_INVALID(key) }, 400);
    }
  }

  if (typeof value === "number") {
    const belowMin = minValue !== null && value < minValue;
    const aboveMax = maxValue !== null && value > maxValue;
    if (belowMin || aboveMax) {
      throw new RouteError({ message: errors.CONFIG_VALUE_OUT_OF_BOUNDS(key) }, 422);
    }
  }
}

async function ensureConfigAdmin(adminId: string): Promise<void> {
  const whitelistedAdmins = await getArrayConfig<string>(
    ConfigKeys.CONFIG_WHITELISTED_ADMINS,
    [],
  );
  if (!whitelistedAdmins.includes(adminId)) {
    logger.info("admin not whitelisted for config", { adminId });
    throw new RouteError({ message: errors.CONFIG_NOT_ALLOWED }, 403);
  }
}

export async function listConfigEntries({
  adminId,
}: {
  adminId: string;
}): Promise<ConfigEntryEntity[]> {
  await ensureConfigAdmin(adminId);
  return ConfigEntryEntity.find({ order: { key: "ASC" } });
}

export async function getConfigEntry({
  key,
  adminId,
}: {
  key: string;
  adminId: string;
}): Promise<ConfigEntryEntity> {
  await ensureConfigAdmin(adminId);
  const entry = await ConfigEntryEntity.findOneBy({ key });
  if (!entry) throw new RouteError({ message: errors.CONFIG_KEY_UNKNOWN(key) }, 404);
  return entry;
}

export async function updateConfigEntry({
  key,
  value,
  adminId,
}: {
  key: string;
  value: any;
  adminId: string;
}): Promise<ConfigEntryEntity> {
  await ensureConfigAdmin(adminId);

  const entry = await ConfigEntryEntity.findOneBy({ key });
  if (!entry) throw new RouteError({ message: errors.CONFIG_KEY_UNKNOWN(key) }, 404);

  ensureConfigValue(entry, value);

  if (
    key === ConfigKeys.CONFIG_WHITELISTED_ADMINS &&
    !(value as string[]).includes(adminId)
  ) {
    throw new RouteError({ message: errors.CONFIG_CANNOT_REMOVE_SELF }, 422);
  }

  await ConfigEntryEntity.update({ key }, { value, updatedBy: adminId });
  entry.value = value;
  entry.updatedBy = adminId;

  await invalidateConfig(key);
  logger.info("config updated", { key, adminId });
  return entry;
}
