import { ConfigKeys } from "controllers/config/configKeys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import { ConfigValueType } from "models/configEntry/config_entry.types";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SeedCatalogConfig");

export const catalogConfig = {
  [ConfigKeys.CATALOG_MAX_DAYS_AHEAD]: {
    value: 14,
    valueType: ConfigValueType.NUMBER,
    minValue: 1,
    maxValue: 60,
    description:
      "Furthest delivery date from today (Africa/Lagos) a listing can have",
  },
  [ConfigKeys.CATALOG_MIN_OPEN_WINDOW_HOURS]: {
    value: 2,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 72,
    description:
      "Minimum hours between publishing a listing and its order deadline",
  },
  [ConfigKeys.CATALOG_MIN_DEADLINE_GAP_HOURS]: {
    value: 6,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 48,
    description:
      "Minimum hours between a listing's order deadline and the start of its delivery date (Africa/Lagos)",
  },
  [ConfigKeys.CATALOG_DISCOVERY_MAX_RADIUS_M]: {
    value: 15_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 500,
    maxValue: 100_000,
    description:
      "Largest straight-line distance (metres) from the customer that discovery returns listings for",
  },
  [ConfigKeys.PRICING_QUOTE_TTL_SECONDS]: {
    value: 600,
    valueType: ConfigValueType.NUMBER,
    minValue: 60,
    maxValue: 3_600,
    description: "How long a price quote stays valid",
  },
  [ConfigKeys.PRICING_DELIVERY_BASE_FEE]: {
    value: 500,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 100_000,
    description: "Delivery fee base amount (NGN)",
  },
  [ConfigKeys.PRICING_DELIVERY_PER_KM_FEE]: {
    value: 150,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 100_000,
    description: "Delivery fee per estimated road km (NGN)",
  },
  [ConfigKeys.PRICING_DELIVERY_MIN_FEE]: {
    value: 500,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 100_000,
    description: "Delivery fee floor (NGN)",
  },
  [ConfigKeys.PRICING_DELIVERY_MAX_FEE]: {
    value: 4_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 100_000,
    description: "Delivery fee ceiling (NGN)",
  },
  [ConfigKeys.PRICING_DELIVERY_MAX_DISTANCE_M]: {
    value: 20_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 1_000,
    maxValue: 200_000,
    description:
      "Longest estimated road distance (metres) between pickup and delivery address",
  },
  [ConfigKeys.PRICING_DELIVERY_ROAD_FACTOR_BPS]: {
    value: 13_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 10_000,
    maxValue: 30_000,
    description:
      "Multiplier from straight-line to estimated road distance, in basis points (13000 = 1.3x)",
  },
  [ConfigKeys.PRICING_MEAL_COMMISSION_BPS]: {
    value: 1_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 5_000,
    description:
      "Platform commission on the meal subtotal, in basis points (1000 = 10%)",
  },
  [ConfigKeys.PRICING_DELIVERY_COMMISSION_BPS]: {
    value: 1_000,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 5_000,
    description:
      "Platform commission on the delivery fee, in basis points (1000 = 10%)",
  },
  [ConfigKeys.PRICING_SERVICE_FEE]: {
    value: 0,
    valueType: ConfigValueType.NUMBER,
    minValue: 0,
    maxValue: 100_000,
    description: "Flat service fee per order (NGN)",
  },
  [ConfigKeys.SERVICE_AREA_CITIES]: {
    value: ["Lagos"],
    valueType: ConfigValueType.ARRAY,
    description:
      "Cities where cooks can publish listings; also served by GET /service-areas",
  },
  [ConfigKeys.GEO_REVERSE_CACHE_TTL_SECONDS]: {
    value: 604_800,
    valueType: ConfigValueType.NUMBER,
    minValue: 60,
    maxValue: 2_592_000,
    description: "How long a reverse geocoding result is cached",
  },
  [ConfigKeys.ACTIVE_GEOCODING_PROVIDER]: {
    value: "GOOGLE",
    valueType: ConfigValueType.STRING,
    description: "Geocoding provider behind GET /geo/reverse (GOOGLE)",
  },
};

export async function seedCatalogConfig() {
  await ConfigEntryEntity.createQueryBuilder()
    .insert()
    .into(ConfigEntryEntity)
    .values(
      Object.entries(catalogConfig).map(([key, entry]) => ({ key, ...entry })),
    )
    .orIgnore()
    .execute();

  logger.info("catalog config seed done", {
    keys: Object.keys(catalogConfig).length,
  });
}
