import { UserEntity } from "models/users/users.entity";
import {
  OnboardingIntent,
  OnboardingStep,
  OnboardingStepName,
} from "./types_onboarding";

export function getPendingOnboardingSteps(user: UserEntity): OnboardingStep[] {
  if (user.role) return [];

  return [
    { step: OnboardingStepName.CHOOSE_INTENT },
    {
      step: OnboardingStepName.ROLE_APPLICATION,
      requiredForIntents: [OnboardingIntent.COOK, OnboardingIntent.RIDER],
    },
  ];
}
