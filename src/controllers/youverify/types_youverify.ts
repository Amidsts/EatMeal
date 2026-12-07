// Shapes follow YouVerify API v2 (https://doc.youverify.co). Only the fields
// we read are typed; confirm against the docs when wiring a new endpoint.

export type YouverifyResponse<T> = {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
};

export type YouverifyCheck = {
  id: string; // provider reference, also sent back on the webhook
  status: string; // "found" | "not_found" | "pending" | ...
  allValidationPassed?: boolean;
  // compare-image / liveness
  imageComparison?: { match?: boolean; confidenceLevel?: number };
  faceMatch?: boolean;
};

export type YouverifyWebhookEvent = {
  event: string;
  data: YouverifyCheck;
};

export enum YouverifyOutcome {
  VERIFIED = "VERIFIED",
  NOT_VERIFIED = "NOT_VERIFIED",
  // call failed (timeout/5xx); no provider ref, left for manual review
  UNAVAILABLE = "UNAVAILABLE",
}

export type YouverifyResult = {
  outcome: YouverifyOutcome;
  providerRef: string | null;
  // redacted: safe to store in provider_result
  summary: Record<string, unknown>;
};
