import { UserRole } from "controllers/users/types_users";
import { OnboardingIntent } from "models/onboardingSteps/onboarding_steps.entity";
import {
  OnboardingstepsParam,
  OnboardingStep,
  OnboardingStepName,
} from "./types_onboarding";

export function resolveNextStep(params: OnboardingstepsParam): OnboardingStep {
  if (!params.emailVerified) return { step: OnboardingStepName.VERIFY_EMAIL };

  if (params.role !== UserRole.CUSTOMER) return { step: OnboardingStepName.DONE };

  if (!params.intent) return { step: OnboardingStepName.CHOOSE_INTENT };
  if (params.intent === OnboardingIntent.ORDER) {
    return { step: OnboardingStepName.DONE };
  }

  if (!params.hasApplication) {
    return {
      step: OnboardingStepName.ROLE_APPLICATION,
      role: params.intent === OnboardingIntent.COOK ? UserRole.COOK : UserRole.RIDER,
    };
  }

  return { step: OnboardingStepName.DONE };
}
