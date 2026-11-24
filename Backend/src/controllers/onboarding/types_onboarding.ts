import { UserRole } from "controllers/users/types_users";
import { OnboardingIntent } from "models/onboardingSteps/onboarding_steps.entity";

export enum OnboardingStepName {
  VERIFY_EMAIL = "VERIFY_EMAIL",
  CHOOSE_INTENT = "CHOOSE_INTENT",
  ROLE_APPLICATION = "ROLE_APPLICATION",
  DONE = "DONE",
}

export type OnboardingStep = Record<"step", OnboardingStepName> &
  Partial<Record<"role", UserRole.COOK | UserRole.RIDER>>;

export type OnboardingstepsParam = {
  emailVerified: boolean;
  role: UserRole;
  intent: OnboardingIntent | null;
  hasApplication: boolean;
};
