import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { getArrayConfig, getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { ReverseGeocodeResult } from "./types_location";
import { getGeocodingProviderHandler } from "./geoCodingProviders";

export * from "./geoCodingProviders";

const logger = createLogger(ModuleType.Controller, "LOCATION");

export async function reverseGeocode({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}): Promise<ReverseGeocodeResult> {
  const lat = Number(latitude.toFixed(5));
  const lng = Number(longitude.toFixed(5));
  const cacheKey = redisKeys.geoReverseKey(lat, lng);

  const cached = await redisClient.get(cacheKey);
  if (cached !== null) return JSON.parse(cached);

  const provider = await getGeocodingProviderHandler();
  let result: ReverseGeocodeResult | null;
  try {
    result = await provider.reverse(lat, lng);
  } catch (error) {
    logger.error("reverse geocoding failed", {
      lat,
      lng,
      error: (error as Error).message,
    });
    throw new RouteError(errors.GEO_LOOKUP_FAILED, 503);
  }
  if (!result) throw new RouteError(errors.GEO_LOOKUP_FAILED, 503);

  const ttlSeconds = await getNumberConfig(
    ConfigKeys.GEO_REVERSE_CACHE_TTL_SECONDS,
    604_800,
  );
  await redisClient.set(cacheKey, JSON.stringify(result), "EX", ttlSeconds);

  return result;
}

export async function getServiceAreaCities(): Promise<string[]> {
  const cities = await getArrayConfig<string>(ConfigKeys.SERVICE_AREA_CITIES, [
    "Lagos",
  ]);
  return [...cities].sort((a, b) => a.localeCompare(b));
}
