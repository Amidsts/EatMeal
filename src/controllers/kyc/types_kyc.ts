import { KycSteps, KycStepStatus } from "models/kyc/kyc.types";

export type IdentitySession = {
  url: string;
  sessionToken: string;
  status: string;
};

export type KycStepView = {
  step: KycSteps;
  status: KycStepStatus;
  submittedAt: Date | null;
  rejectionReason: string | null;
};

