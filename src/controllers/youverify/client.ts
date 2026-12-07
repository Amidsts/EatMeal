import appConfig from "configs";
import { IdDocumentType } from "models/kyc/kyc.types";
import { axiosApi } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import {
  YouverifyCheck,
  YouverifyOutcome,
  YouverifyResponse,
  YouverifyResult,
} from "./types_youverify";

const logger = createLogger(ModuleType.Controller, "YOUVERIFY_CLIENT");

const { youverifyBaseUrl, youverifyApiKey } = appConfig;

const REQUEST_TIMEOUT_MS = 20000;

// TODO(kyc): confirm plate-number and compare-image paths against YouVerify docs before go-live
const PATHS = {
  [IdDocumentType.NIN]: "/v2/api/identity/ng/nin",
  [IdDocumentType.INTERNATIONAL_PASSPORT]: "/v2/api/identity/ng/passport",
  [IdDocumentType.VOTERS_CARD]: "/v2/api/identity/ng/pvc",
  DRIVERS_LICENCE: "/v2/api/identity/ng/drivers-license",
  PLATE_NUMBER: "/v2/api/identity/ng/plate-number",
  COMPARE_IMAGE: "/v2/api/identity/compare-image",
};

function isVerified(check: YouverifyCheck): boolean {
  if (check.imageComparison || check.faceMatch !== undefined) {
    return check.imageComparison?.match === true || check.faceMatch === true;
  }
  return check.status === "found" && check.allValidationPassed !== false;
}

/** Keeps only non-PII fields of a YouVerify check. */
export function summarizeCheck(check: YouverifyCheck): Record<string, unknown> {
  return {
    id: check.id,
    status: check.status,
    allValidationPassed: check.allValidationPassed,
    match: check.imageComparison?.match ?? check.faceMatch,
    confidenceLevel: check.imageComparison?.confidenceLevel,
  };
}

export function toResult(check: YouverifyCheck): YouverifyResult {
  return {
    outcome: isVerified(check) ? YouverifyOutcome.VERIFIED : YouverifyOutcome.NOT_VERIFIED,
    providerRef: check?.id ? String(check.id) : null,
    summary: summarizeCheck(check),
  };
}

/**
 * Never throws: a failed call returns UNAVAILABLE so the submission stays
 * PENDING for manual review.
 */
async function callYouverify(
  path: string,
  payload: Record<string, unknown>,
  context: { userId: string; check: string },
): Promise<YouverifyResult> {
  try {
    const response = await axiosApi<YouverifyResponse<YouverifyCheck>>(
      `${youverifyBaseUrl}${path}`,
      "post",
      {
        headers: { token: youverifyApiKey, "Content-Type": "application/json" },
        timeout: REQUEST_TIMEOUT_MS,
      },
      { ...payload, isSubjectConsent: true },
    );
    const result = toResult(response.data);
    logger.info("youverify check completed", { ...context, outcome: result.outcome, providerRef: result.providerRef });
    return result;
  } catch (error: any) {
    const status = error?.response?.status;
    const data = error?.response?.data?.data as YouverifyCheck | undefined;
    // 4xx with a check body (e.g. not found) is an answer, not an outage
    if (status && status < 500 && data?.id) {
      const result = toResult(data);
      logger.info("youverify check rejected", { ...context, status, providerRef: result.providerRef });
      return result;
    }
    logger.error("youverify call failed", { ...context, status, message: error?.message });
    return { outcome: YouverifyOutcome.UNAVAILABLE, providerRef: null, summary: { error: status ?? "NETWORK" } };
  }
}

export function verifyGovernmentId(
  {
    idType,
    idNumber,
    firstName,
    lastName,
    dateOfBirth,
  }: {
    idType: IdDocumentType;
    idNumber: string;
    firstName: string;
    lastName: string;
    dateOfBirth: string;
  },
  userId: string,
) {
  return callYouverify(
    PATHS[idType],
    {
      id: idNumber,
      lastName,
      validations: { data: { firstName, lastName, dateOfBirth } },
    },
    { userId, check: idType },
  );
}

/** Liveness: selfie is face-matched against the submitted ID document image. */
export function verifyFaceMatch(
  { selfieUrl, idImageUrl }: { selfieUrl: string; idImageUrl: string },
  userId: string,
) {
  return callYouverify(
    PATHS.COMPARE_IMAGE,
    { image1: selfieUrl, image2: idImageUrl },
    { userId, check: "LIVENESS" },
  );
}

export function verifyDriversLicence(
  { licenceNumber, firstName, lastName }: { licenceNumber: string; firstName: string; lastName: string },
  userId: string,
) {
  return callYouverify(
    PATHS.DRIVERS_LICENCE,
    { id: licenceNumber, validations: { data: { firstName, lastName } } },
    { userId, check: "DRIVERS_LICENCE" },
  );
}

export function verifyPlateNumber({ plateNumber }: { plateNumber: string }, userId: string) {
  return callYouverify(PATHS.PLATE_NUMBER, { id: plateNumber }, { userId, check: "PLATE_NUMBER" });
}
