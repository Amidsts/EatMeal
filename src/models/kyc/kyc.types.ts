import { UserRole } from "controllers/users/types_users";

export enum KycProvider {
  DIDIT = "DIDIT",
}

export enum IdDocumentType {
  NATIONAL_ID = "NATIONAL_ID",
  INTERNATIONAL_PASSPORT = "INTERNATIONAL_PASSPORT",
  DRIVERS_LICENCE = "DRIVERS_LICENCE",
}

export enum KycSteps {
  ADDRESS = "ADDRESS",
  ID_DOCUMENT = "ID_DOCUMENT",
  LIVENESS = "LIVENESS",
  KITCHEN_PHOTOS = "KITCHEN_PHOTOS",
}

export enum KycStepStatus {
  NOT_STARTED = "NOT_STARTED",
  IN_PROGRESS = "IN_PROGRESS",
  SUBMITTED = "SUBMITTED",
  VERIFIED = "VERIFIED",
  REJECTED = "REJECTED",
  ACTION_REQUIRED = "ACTION_REQUIRED",
}

export const ROLE_KYC_STEPS: Partial<Record<UserRole, KycSteps[]>> = {
  [UserRole.COOK]: [
    KycSteps.ADDRESS,
    KycSteps.ID_DOCUMENT,
    KycSteps.LIVENESS,
    KycSteps.KITCHEN_PHOTOS,
  ],
  [UserRole.RIDER]: [KycSteps.ADDRESS, KycSteps.ID_DOCUMENT, KycSteps.LIVENESS],
};
