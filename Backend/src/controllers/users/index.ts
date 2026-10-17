import createLogger, { ModuleType } from "utils/logger";
import { UserEntity } from "models/users/users.entity";
import { FavouritesEntity } from "models/favourites/favourites.entity";
import { InternalError, RouteError } from "configs/errors";
import { UserRole } from "./types_users";
import { getUser } from "controllers/auth/util_auth";
import { LoginOption } from "models/auth/auth.entity";
import { LocationEntity } from "models/location/location.entity";
import { UserLocationEntity } from "models/userLocations/user_location.entity";
import { completedUserLoginResponse } from "controllers";
import { uploadImage } from "configs/fileStorage";

const logger = createLogger(ModuleType.Controller, "USERS");

export async function getUserProfile(userId: string) {
  logger.info("retrieving user profile", { userId });

  const user = await UserEntity.getUserByIdWithLocation(userId);
  return user;
}

export async function addFavouriteCook(userId: string, cookId: string) {
  logger.info("adding favourite cook", { userId, cookId });

  const [_user, cook] = await Promise.all([getUser(userId), getUser(cookId)]);

  if (cook.role !== UserRole.COOK) {
    const error = new RouteError("The specified user is not a cook");
    logger.info("specified user is not a cook", { cookId, error });
    throw error;
  }

  const favouriteCook = await FavouritesEntity.getFavourite({ userId, cookId });
  if (favouriteCook) return favouriteCook;

  const newFavourite = await FavouritesEntity.createFavourite({
    userId,
    cookId,
  });
  return newFavourite;
}

export async function removeFavouriteCook(userId: string, cookId: string) {
  logger.info("removing favourite cook", { userId, cookId });
  const [_user, cook] = await Promise.all([getUser(userId), getUser(cookId)]);

  const deleted = await FavouritesEntity.updateFavourite(
    { userId, cookId, isDeleted: false },
    { isDeleted: true },
  );
  if (!deleted) {
    const error = new RouteError("Favourite cook not found");
    logger.info("favourite cook not found", { userId, cookId, error });
    throw error;
  }

  return { message: "Favourite cook removed successfully" };
}

export async function completeUserProfile({
  userId,
  latitude,
  longitude,
  firstName,
  lastName,
  loginOption,
  phoneNumber,
  countryCode,
}: {
  userId: string;
  latitude: number;
  longitude: number;
  firstName: string;
  lastName: string;
  loginOption: LoginOption;
  phoneNumber: string;
  countryCode: string;
}) {
  logger.info("complete user profile request", {
    userId,
    latitude,
    longitude,
    firstName,
    lastName,
    loginOption,
    phoneNumber,
    countryCode,
  });

  let user = await getUser(userId);

  // when user select location on FE, a request to create location is ent to the BE,
  // which store location in the db
  const location = await LocationEntity.findByCoordinates(latitude, longitude);
  if (!location) {
    const error = new RouteError("Location not found");
    logger.info("location not found", { userId, latitude, longitude, error });
    throw error;
  }

  let userLocation = await UserLocationEntity.getLocationByUserId(userId);
  if (userLocation && user.isComplete) {
    logger.info("User profile already complete, returning login response", {
      userId,
    });
    const response = await completedUserLoginResponse(user, loginOption);
    return response;
  }

  if (userLocation) {
    userLocation = await UserLocationEntity.updateUserLocation(
      userId,
      location.id,
    );
  } else {
    userLocation = await UserLocationEntity.create({
      userId,
      locationId: location.id,
    }).save();
  }

  logger.info("Updating user profile to complete", { userId });
  const updatedUser = await UserEntity.updateUser(
    { id: user.id },
    {
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`,
      phoneNumber,
      phoneNumberCountryCode: countryCode,
      country: location.country,
      isComplete: true,
    },
  );
  if (!updatedUser) throw new InternalError("Account not found");
  user = updatedUser;

  const response = await completedUserLoginResponse(user, loginOption);
  return response;
}

export async function uploadProfilePicture({
  userId,
  file,
  publicId,
}: {
  userId: string;
  file: Express.Multer.File;
  publicId?: string;
}) {
  logger.info("Uploading profile picture for user", { userId });
  await getUser(userId);

  try {
    const result = await uploadImage({
      folderName: "profile-pictures",
      file,
      resourceType: "image",
      ...(publicId && { publicId }),
    });

    logger.info("Image uploaded successfully", { userId, result });
    return {
      imageUrl: (result as any).secure_url,
      publicId: (result as any).public_id,
      metadata: result,
    };
  } catch (error) {
    logger.error("Error uploading profile picture", { userId, error });
    throw error;
  }
}
