import { getUser } from "controllers/auth/util_auth";
import { AppDataSource } from "models/datasource";
import { RoleApplicationEntity } from "models/roleApplication/role_application.entity";
import { UserEntity } from "models/users/users.entity";
import { IsNull } from "typeorm";
import createLogger, { ModuleType } from "utils/logger";
import {
  CompleteOnboardingParams,
  OnboardingIntent,
  ROLE_FOR_INTENT,
} from "./types_onboarding";

export * from "./types_onboarding";
export { getPendingOnboardingSteps } from "./util_onboarding";

const logger = createLogger(ModuleType.Controller, "ONBOARDING");

export async function completeOnboarding({
  userId,
  sessionId,
  intent,
  cookApplication,
  riderApplication,
}: CompleteOnboardingParams & { sessionId?: string }) {
  logger.info("complete onboarding request", { userId, intent });

  const user = await getUser(userId);
  if (user.role) {
    logger.info("onboarding already completed", { userId });
    return {
      user,
      onboardingSteps: [],
    };
  }

  const role = ROLE_FOR_INTENT[intent];

  const roleApplication = await AppDataSource.transaction(async (manager) => {
    const result = await manager
      .getRepository(UserEntity)
      .update({ id: userId, role: IsNull() }, { role });
    if (result.affected !== 1) {
      return 
    }

    if (intent === OnboardingIntent.ORDER) return;

    return manager.getRepository(RoleApplicationEntity).save({
      userId,
      kitchenName: cookApplication?.kitchenName,
      plateNumber: riderApplication?.plateNumber,
      metadata: {
        userId,
        sessionId,
        intent,
        cookApplication,
        riderApplication,
      },
    });
  });

  logger.info("onboarding completed", { userId, role });

  return {
    user: await getUser(userId),
    roleApplication,
    onboardingSteps: [],
  };
}
