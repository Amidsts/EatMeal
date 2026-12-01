import * as geolib from "geolib";
import { RouteError } from "configs/errors";
import { getArrayConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Util, "SERVICE_AREA");

export type SupportedCity = {
  city: string;
  state: string;
  polygon: [number, number][];
};

export async function assertInServiceArea(
  latitude: number,
  longitude: number,
): Promise<SupportedCity | null> {
  const cities = await getArrayConfig<SupportedCity>(
    ConfigKeys.AUTH_SUPPORTED_CITIES,
    [],
  );
  if (!cities.length) {
    logger.warn("AUTH_SUPPORTED_CITIES not configured, accepting point", {
      latitude,
      longitude,
    });
    return null;
  }

  const match = cities.find(
    (city) =>
      Array.isArray(city.polygon) &&
      city.polygon.length >= 3 &&
      geolib.isPointInPolygon(
        { latitude, longitude },
        city.polygon.map(([lng, lat]) => ({ latitude: lat, longitude: lng })),
      ),
  );
  if (!match) {
    throw new RouteError(errors.ADDRESS_OUTSIDE_SERVICE_AREA, 422);
  }
  return match;
}
