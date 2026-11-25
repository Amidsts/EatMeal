import { UserRole } from "controllers/users/types_users";

export enum OnboardingIntent {
  ORDER = "ORDER",
  COOK = "COOK",
  RIDER = "RIDER",
}

export const ROLE_FOR_INTENT: Record<OnboardingIntent, UserRole> = {
  [OnboardingIntent.ORDER]: UserRole.CUSTOMER,
  [OnboardingIntent.COOK]: UserRole.COOK,
  [OnboardingIntent.RIDER]: UserRole.RIDER,
};

export enum OnboardingStepName {
  CHOOSE_INTENT = "CHOOSE_INTENT",
  ROLE_APPLICATION = "ROLE_APPLICATION",
}

export type OnboardingStep = {
  step: OnboardingStepName;
  requiredForIntents?: OnboardingIntent[];
};

export type CompleteOnboardingParams = {
  userId: string;
  intent: OnboardingIntent;
  cookApplication?: { kitchenName: string };
  riderApplication?: { plateNumber: string };
};
