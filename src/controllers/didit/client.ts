import appConfig from "configs";
import { IntegrationError } from "configs/errors";
import { IdDocumentType } from "models/kyc/kyc.types";
import { axiosApi } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import { DiditDecisionResponse, DiditSession } from "./types_didit";

const logger = createLogger(ModuleType.Controller, "DIDIT_CLIENT");

const { didit } = appConfig;

const REQUEST_TIMEOUT_MS = 20000;

export const DIDIT_DOCUMENT_TYPE_CODES: Record<IdDocumentType, string> = {
  [IdDocumentType.NATIONAL_ID]: "ID",
  [IdDocumentType.INTERNATIONAL_PASSPORT]: "P",
  [IdDocumentType.DRIVERS_LICENCE]: "DL",
};

export async function startDiditSession({
  userId,
  docType,
}: {
  userId: string;
  docType: IdDocumentType;
}): Promise<DiditSession> {
  try {
    return await axiosApi<DiditSession>(
      `${didit.baseUrl}/v3/session/`,
      "post",
      {
        headers: {
          "x-api-key": didit.apiKey,
          "content-type": "application/json",
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      {
        workflow_id: didit.workflowId,
        vendor_data: userId,
        callback: didit.callbackUrl,
        expected_details: {
          expected_document_types: [DIDIT_DOCUMENT_TYPE_CODES[docType]],
        },
      },
    );
  } catch (error: any) {
    logger.error("didit session creation failed", {
      userId,
      status: error?.response?.status,
      errorMessage: error?.message,
      error,
    });
    throw new IntegrationError(
      "Identity verification is unavailable, please try again",
      503,
    );
  }
}

export async function getDiditSessionDecision(
  sessionId: string,
): Promise<DiditDecisionResponse> {
  try {
    return await axiosApi<DiditDecisionResponse>(
      `${didit.baseUrl}/v3/session/${encodeURIComponent(sessionId)}/decision/`,
      "get",
      {
        headers: {
          "x-api-key": didit.apiKey,
          "content-type": "application/json",
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
    );
  } catch (error: any) {
    logger.error("didit decision fetch failed", {
      sessionId,
      status: error?.response?.status,
      errorMessage: error?.message,
      error,
    });
    throw new IntegrationError(
      "Failed to fetch identity verification decision",
      503,
    );
  }
}
