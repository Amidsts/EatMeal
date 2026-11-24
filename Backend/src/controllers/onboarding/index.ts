import { RouteError } from "configs/errors";
import { UserRole } from "controllers/users/types_users";
import {
  OnboardingIntent,
  OnboardingStepsEntity,
} from "models/onboardingSteps/onboarding_steps.entity";
import { UserEntity } from "models/users/users.entity";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { OnboardingStep } from "./types_onboarding";
import { resolveNextStep } from "./util_onboarding";

export * from "./types_onboarding";
export { resolveNextStep } from "./util_onboarding";

const logger = createLogger(ModuleType.Controller, "ONBOARDING");

export async function getOrCreateOnboardingSteps(
  userId: string,
): Promise<OnboardingStepsEntity> {
  await OnboardingStepsEntity.createQueryBuilder()
    .insert()
    .into(OnboardingStepsEntity)
    .values({ userId })
    .orIgnore()
    .execute();

  return OnboardingStepsEntity.findOneByOrFail({ userId });
}

export async function getNextStepForUser(
  user: UserEntity,
  onboarding?: OnboardingStepsEntity | null,
): Promise<OnboardingStep> {
  if (!onboarding) {
    onboarding = await OnboardingStepsEntity.findOneBy({ userId: user.id })!;
  }

  return resolveNextStep({
    emailVerified: user.emailVerified,
    role: user.role,
    intent: onboarding?.intent ?? null,
    // TODO: replace once the role application table exists (D14 in
    // spec-document/onboarding.md). Only when role is CUSTOMER and intent is
    // COOK/RIDER, fetch the user's latest application for that intent's role
    // and pass `application: { status } | null` instead of a boolean, so
    // resolveNextStep can map none/DRAFT -> ROLE_APPLICATION and
    // PENDING/REJECTED -> DONE with a status banner.
    hasApplication: false,
  });
}

export async function setOnboardingIntent(
  userId: string,
  intent: OnboardingIntent,
) {
  logger.info("set onboarding intent request", { userId, intent });

  const user = await getUser(userId);
  if (user.role !== UserRole.CUSTOMER) {
    throw new RouteError(errors.INTENT_NOT_ALLOWED, 403);
  }

  await OnboardingStepsEntity.upsert({ userId, intent }, ["userId"]);

  const nextStep = await getNextStepForUser(user);
  return { intent, nextStep };
}
