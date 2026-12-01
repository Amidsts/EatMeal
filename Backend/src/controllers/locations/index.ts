import { formatLocationFromCoords } from "configs/locationLibray/openStreetMap";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { errors } from "utils/errors";
import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "LOCATIONS");

//Locate me
export async function getLocation(latitude: number, longitude: number) {
  logger.info("retrieving location by coordinates", { latitude, longitude });

  let res;
  try {
    res = await formatLocationFromCoords(
      latitude.toString(),
      longitude.toString(),
    );
  } catch (error) {
    logger.error("error formatting location from coordinates", { error });
    throw error;
  }

  const { city, state, country, address } = res;
  return { location: address ?? `${city}, ${state}, ${country}` };
}

// export async function isWithinRadius(
//   userId: string,
//   latitude: number,
//   longitude: number,
//   radiusInMeters: number,
// ) {
//   logger.info("checking if user is within radius", {
//     userId,
//     latitude,
//     longitude,
//     radiusInMeters,
//   });

//   const userLocation = await UserLocationEntity.getLocationByUserId(userId);
//   if (!userLocation) {
//     logger.error("user location not found", { userId });
//     throw new RouteError("User location not found");
//   }

//   const distance = geolib.getDistance(
//     { latitude, longitude },
//     {
//       latitude: userLocation.latitude,
//       longitude: userLocation.longitude,
//     },
//   );

//   return distance <= radiusInMeters;
// }

export const getCooks = async ({
  userId,
  lat,
  lng,
  count,
}: {
  userId: string;
  lat?: number;
  lng?: number;
  count?: number;
}) => {
  // TODO: default address was removed; decide the fallback when no
  // coordinates are sent (e.g. an addressId). Coordinates are required for now.
  if (lat === undefined || lng === undefined) {
    logger.info("no coordinates provided", { userId });
    throw new RouteError(errors.ADDRESS_NOT_FOUND, 400);
  }

  logger.info("retrieving cooks by location", { userId, lat, lng, count });
  return CookProfileEntity.findNearbyCooks({
    latitude: lat,
    longitude: lng,
    limit: count,
  });
};
