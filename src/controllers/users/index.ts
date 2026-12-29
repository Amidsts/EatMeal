import createLogger, { ModuleType } from "utils/logger";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { IsNull, MoreThan } from "typeorm";
import { RouteError } from "configs/errors";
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
