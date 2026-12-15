import {
  IdDocumentType,
  KycProvider,
  KycSteps,
  KycStepStatus,
} from "models/kyc/kyc.types";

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

export type StartIdentitySessionParams = {
  userId: string;
  docType: IdDocumentType;
};

export type IdentityProviderSession = {
  sessionId: string;
  url: string;
  sessionToken: string;
  status: KycStepStatus;
};

export type IdentitySessionMetadata = {
  provider: KycProvider;
  sessionId: string;
  url: string;
  status: KycStepStatus;
};

export interface IdentityProviderHandler {
  startSession: (params: StartIdentitySessionParams) => Promise<IdentityProviderSession>;
}

