import { expect } from "chai";
import { UserRole } from "controllers/users/types_users";
import { getPendingOnboardingSteps } from "./util_onboarding";
import { OnboardingIntent, OnboardingStepName, ROLE_FOR_INTENT } from "./types_onboarding";
import { makeUser } from "test/helpers/fixtures";

describe("Onboarding helpers that work out which onboarding steps a user still has to complete", () => {
  it("should return CHOOSE_INTENT and ROLE_APPLICATION (for cooks and riders) when the user has no role", () => {
    expect(getPendingOnboardingSteps(makeUser({ role: null }))).to.deep.equal([
      { step: OnboardingStepName.CHOOSE_INTENT },
      {
        step: OnboardingStepName.ROLE_APPLICATION,
        requiredForIntents: [OnboardingIntent.COOK, OnboardingIntent.RIDER],
      },
    ]);
  });

  for (const role of Object.values(UserRole)) {
    it(`should return no pending steps when the user is a ${role}`, () => {
      expect(getPendingOnboardingSteps(makeUser({ role }))).to.deep.equal([]);
    });
  }

  it("should map ORDER to CUSTOMER, COOK to COOK and RIDER to RIDER", () => {
    expect(ROLE_FOR_INTENT).to.deep.equal({
      [OnboardingIntent.ORDER]: UserRole.CUSTOMER,
      [OnboardingIntent.COOK]: UserRole.COOK,
      [OnboardingIntent.RIDER]: UserRole.RIDER,
    });
  });
});
