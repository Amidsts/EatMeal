import { IdDocumentType, KycProvider, KycStepStatus } from "models/kyc/kyc.types";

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
