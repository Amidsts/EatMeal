import { UserEntity } from "models/users/users.entity";
import { OnboardingStep } from "controllers/onboarding/types_onboarding";

export interface VerifyOtpResponse {
  user: UserEntity;
  nextStep: OnboardingStep;
  accessToken: string;
  refreshToken: string;
}
