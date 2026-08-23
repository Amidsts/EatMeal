import { RouteError } from "configs/errors";
import { FeatureFlagEntity } from "models/featureFlag/feature_flag.entity";
import { FeatureFlagKeyType } from "models/featureFlag/feature_flag.types";
import { FlagKeys } from "./flagKeys";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "FEATURE_FLAG");

export async function createFeatureFlag({
  key,
  keyType,
  value,
  adminId,
}: {
  key: string;
  keyType: FeatureFlagKeyType;
  value: any;
  adminId: string;
}): Promise<FeatureFlagEntity> {
  const whitelistedAdmins = await getArrayFlag<string>(
    FlagKeys.CREATE_FEATURE_FLAG_WHITELISTED_ADMINS,
    [],
  );
  if (!whitelistedAdmins.includes(adminId)) {
    logger.info("admin not whitelisted to create feature flag", {
      adminId,
    });
    throw new RouteError("admin not allowed to create feature flags", 403);
  }

  const existing = await FeatureFlagEntity.getFeatureFlag({ key, keyType });
  if (existing) {
    logger.info("flag already exists", { existing });
    return existing;
  }

  const typedValue = resolveValue(keyType, value);
  const flag = await FeatureFlagEntity.createFeatureFlag({
    key,
    keyType,
    ...typedValue,
  });

  logger.info("feature flag created", { key, keyType });
  return flag;
}

export async function updateFeatureFlag({
  key,
  value,
}: {
  key: string;
  value: any;
}): Promise<FeatureFlagEntity> {
  const existing = await FeatureFlagEntity.getFeatureFlag({ key });
  if (!existing) {
    throw new RouteError(`Feature flag "${key}" not found`, 404);
  }

  const data = resolveValue(existing.keyType, value);
  const updated = await FeatureFlagEntity.updateFeatureFlag({ key }, data);

  logger.info("feature flag updated", { key });
  return updated as FeatureFlagEntity;
}

export async function getBooleanFlag(
  key: string,
  defaultValue: boolean = false,
): Promise<boolean> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.BOOL,
  });

  return flag?.booleanValue ?? defaultValue;
}

export async function getArrayFlag<T = any>(
  key: string,
  defaultValue: T[] = [],
): Promise<T[]> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.ARRAY,
  });

  return (flag?.arrayValue as T[]) ?? defaultValue;
}

export async function getStringFlag(
  key: string,
  defaultValue: string = "",
): Promise<string> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.STRING,
  });

  return flag?.stringValue ?? defaultValue;
}

export async function getNumberFlag(
  key: string,
  defaultValue: number = 0,
): Promise<number> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.INTEGER,
  });

  return flag?.numberValue ?? defaultValue;
}

export async function getDateFlag(
  key: string,
  defaultValue: Date = new Date(0),
): Promise<Date> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.DATE,
  });

  return flag?.dateValue ?? defaultValue;
}

export async function getJsonFlag(
  key: string,
  defaultValue = {},
): Promise<Record<string, any>> {
  const flag = await FeatureFlagEntity.getFeatureFlag({
    key,
    keyType: FeatureFlagKeyType.JSON,
  });

  return JSON.parse(flag?.jsonValue) ?? defaultValue;
}

function resolveValue(keyType: FeatureFlagKeyType, value: any) {
  switch (keyType) {
    case FeatureFlagKeyType.BOOL:
      if (typeof value !== "boolean") {
        throw new RouteError(
          `value must be a boolean for keyType ${keyType}`,
          400,
        );
      }
      return { booleanValue: value };

    case FeatureFlagKeyType.ARRAY:
      if (!Array.isArray(value)) {
        throw new RouteError(
          `value must be an array for keyType ${keyType}`,
          400,
        );
      }
      return { arrayValue: value };

    case FeatureFlagKeyType.STRING:
      if (typeof value !== "string") {
        throw new RouteError(
          `value must be a string for keyType ${keyType}`,
          400,
        );
      }
      return { stringValue: value };

    case FeatureFlagKeyType.INTEGER:
      if (typeof value !== "number" || Number.isNaN(value)) {
        throw new RouteError(
          `value must be a number for keyType ${keyType}`,
          400,
        );
      }
      return { numberValue: value };

    case FeatureFlagKeyType.DATE: {
      const date = new Date(value as string);
      if (Number.isNaN(date.getTime())) {
        throw new RouteError(
          `value must be a valid date for keyType ${keyType}`,
          400,
        );
      }
      return { dateValue: date };
    }

    case FeatureFlagKeyType.JSON: {
      const formattedValue = JSON.parse(value);

      if (typeof value !== "string" || typeof formattedValue !== "object") {
        throw new RouteError(
          `value must be an object for keyType ${keyType}`,
          400,
        );
      }

      return { jsonValue: value };
    }
    default:
      throw new RouteError(`Unsupported keyType: ${keyType}`, 400);
  }
}
