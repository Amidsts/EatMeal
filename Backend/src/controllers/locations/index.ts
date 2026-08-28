import { LocationEntity } from "models/location/location.entity";
import geolib from "geolib";
import { formatLocationFromCoords } from "configs/locationLibray/openStreetMap";
import { UserLocationEntity } from "models/userLocations/user_location.entity";
import { InternalError, RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";
import { handlePaginate } from "utils";
import { getUser } from "controllers/auth/util_auth";

const logger = createLogger(ModuleType.Controller, "LOCATIONS");

export async function getAllLocations({
  page,
  per_page,
}: {
  page?: number;
  per_page?: number;
}) {
  logger.info("retrieving all locations", { page, per_page });

  const { skip, limit } = handlePaginate({ page, per_page });

  let locations;
  try {
    locations = await LocationEntity.getLocationsGroupedByState({
      skip,
      limit,
    });
  } catch (error) {
    logger.error("error retrieving all locations", { error });
    throw error;
  }

  return locations;
}

//Locate me
export async function getLocation(latitude: number, longitude: number) {
  logger.info("retrieving location by coordinates", { latitude, longitude });

  let location = await LocationEntity.findByCoordinates(latitude, longitude);
  if (location) {
    const address =
      location.address ?? (await backfillLocationAddress(location));
    return { location: address };
  }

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
  logger.info("formatted location from coordinates", {
    city,
    state,
    country,
    address,
  });

  location = await LocationEntity.createLocation({
    latitude,
    longitude,
    city,
    state,
    country,
    address,
  });

  return {
    location: location.address ?? `${city}, ${state}, ${country}`,
  };
}

export async function getUserLocation(userId: string) {
  const userLocation = await UserLocationEntity.getLocationByUserId(userId);
  if (!userLocation) {
    logger.error("user location not found", { userId });
    throw new RouteError("User location not found");
  }

  return userLocation;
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
  const user = await getUser(userId);

  const location = await UserLocationEntity.getLocationByUserId(user.id);
  if (!location) {
    const error = new InternalError("Invalid location cordinates for user");
    logger.info("Invalid location cordinates for user", { userId });
    throw error;
  }

  logger.info("retrieving cooks by location", { userId, lat, lng, count });
  lat = lat || location.latitude;
  lng = lng || location.longitude;
  const cooks = await LocationEntity.getCooksByLocation(lat, lng, count);
  return cooks;
};

async function backfillLocationAddress(
  location: LocationEntity,
): Promise<string> {
  logger.info("backfilling missing location address", {
    locationId: location.id,
  });

  let res;
  try {
    res = await formatLocationFromCoords(
      location.latitude.toString(),
      location.longitude.toString(),
    );
  } catch (error) {
    logger.error("error formatting location from coordinates", { error });
    throw error;
  }

  const updated = await LocationEntity.updateLocation(
    { id: location.id },
    { address: res.address },
  );

  return updated?.address ?? res.address;
}
