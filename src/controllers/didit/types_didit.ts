import { KycStepStatus } from "models/kyc/kyc.types";

export enum DiditSessionStatus {
  NOT_STARTED = "Not Started",
  IN_PROGRESS = "In Progress",
  AWAITING_USER = "Awaiting User",
  IN_REVIEW = "In Review",
  APPROVED = "Approved",
  DECLINED = "Declined",
  RESUBMITTED = "Resubmitted",
  ABANDONED = "Abandoned",
  EXPIRED = "Expired",
  KYC_EXPIRED = "Kyc Expired",
}

export const DIDIT_SESSION_STATUS: Record<DiditSessionStatus, KycStepStatus> = {
  [DiditSessionStatus.NOT_STARTED]: KycStepStatus.IN_PROGRESS,
  [DiditSessionStatus.IN_PROGRESS]: KycStepStatus.IN_PROGRESS,
  [DiditSessionStatus.AWAITING_USER]: KycStepStatus.IN_PROGRESS,
  [DiditSessionStatus.IN_REVIEW]: KycStepStatus.SUBMITTED,
  [DiditSessionStatus.APPROVED]: KycStepStatus.VERIFIED,
  [DiditSessionStatus.DECLINED]: KycStepStatus.REJECTED,
  [DiditSessionStatus.RESUBMITTED]: KycStepStatus.ACTION_REQUIRED,
  [DiditSessionStatus.ABANDONED]: KycStepStatus.ACTION_REQUIRED,
  [DiditSessionStatus.EXPIRED]: KycStepStatus.ACTION_REQUIRED,
  [DiditSessionStatus.KYC_EXPIRED]: KycStepStatus.ACTION_REQUIRED,
};

export type DiditSession = {
  session_id: string;
  session_token: string;
  url: string;
  status: DiditSessionStatus;
  expires_at?: string;
};

export type DiditWarning = {
  risk?: string;
  short_description?: string;
  long_description?: string;
};

export type DiditIdVerification = {
  status: string;
  document_type?: string;
  document_number?: string;
  date_of_issue?: string;
  expiration_date?: string;
  issuing_state?: string;
  front_image?: string;
  back_image?: string;
  portrait_image?: string;
  warnings?: DiditWarning[];
};

export type DiditLivenessCheck = {
  status: string;
  score?: number;
  reference_image?: string;
  warnings?: DiditWarning[];
};

export type DiditFaceMatch = {
  status: string;
  warnings?: DiditWarning[];
};

export type DiditDecisionResponse = {
  session_id: string;
  status: DiditSessionStatus;
  vendor_data?: string;
  id_verifications?: DiditIdVerification[];
  liveness_checks?: DiditLivenessCheck[];
  face_matches?: DiditFaceMatch[];
};

export type DiditWebhookPayload = {
  event_id: string;
  webhook_type: string;
  created_at: number;
  timestamp?: number;
  session_id: string;
  status: DiditSessionStatus;
  vendor_data?: string;
};

export type DiditWebhookJob = {
  webhookEventId: string;
};
