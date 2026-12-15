import createLogger, { ModuleType } from "utils/logger";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { IsNull, MoreThan } from "typeorm";
import { FavouritesEntity } from "models/favourites/favourites.entity";
import { RouteError } from "configs/errors";
import { UserRole, UserStatus } from "./types_users";
import { getUser } from "controllers/auth/util_auth";
// import { getOnboardingStepsFor } from "controllers/onboarding";
import { errors } from "utils/errors";

export * from "./changeUserStatus";

const logger = createLogger(ModuleType.Controller, "USERS");

// export async function getUserProfile(userId: string) {
//   logger.info("retrieving user profile", { userId });

//   const user = await getUser(userId);
//   return { user, onboardingSteps: await getOnboardingStepsFor(user) };
// }

export async function getUserSessions(userId: string) {
  return SessionEntity.find({
    select: {
      id: true,
      deviceName: true,
      platform: true,
      appVersion: true,
      lastUsedAt: true,
    },
    where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
  });
}

export async function updateUserProfile(
  userId: string,
  data: Partial<Pick<UserEntity, "firstName" | "lastName" | "phoneNumber">>,
) {
  logger.info("update user profile request", {
    userId,
    fields: Object.keys(data),
  });

  await getUser(userId);
  try {
    return await UserEntity.updateUser({ id: userId }, data);
  } catch (error: any) {
    if (error?.code === "23505") {
      throw new RouteError(errors.AUTH_PHONE_TAKEN, 409);
    }
    throw error;
  }
}

export async function addFavouriteCook(userId: string, cookId: string) {
  logger.info("adding favourite cook", { userId, cookId });

  const [_user, cook] = await Promise.all([getUser(userId), getUser(cookId)]);

  if (cook.role !== UserRole.COOK || cook.status !== UserStatus.ACTIVE) {
    const error = new RouteError({ message: "The specified user is not a cook" });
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
    const error = new RouteError({ message: "Favourite cook not found" });
    logger.info("favourite cook not found", { userId, cookId, error });
    throw error;
  }

  return { message: "Favourite cook removed successfully" };
}
