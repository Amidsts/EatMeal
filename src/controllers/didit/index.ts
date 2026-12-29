import crypto from "crypto";
import appConfig from "configs";
import { IntegrationError, RouteError } from "configs/errors";
import { getKycStatus } from "controllers/kyc";
import { changeUserStatus } from "controllers/users/changeUserStatus";
import { UserStatus } from "controllers/users/types_users";
import { AppDataSource } from "models/datasource";
import { IdDocumentEntity } from "models/idDocument/id_document.entity";
import { KycSteps, KycStepStatus } from "models/kyc/kyc.types";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { LivenessCheckEntity } from "models/livenessCheck/liveness_check.entity";
import { WebhookEventEntity } from "models/webhookEvent/webhook_event.entity";
import { encryptText, maskNumber } from "utils/encryption";
import createLogger, { ModuleType } from "utils/logger";
import { Country } from "utils/types";
import { enqueueDiditWebhookEvent } from "workers/queues";
import { getDiditSessionDecision } from "./client";
import {
  DiditDecisionResponse,
  DIDIT_SESSION_STATUS,
  DiditSessionStatus,
  DiditWarning,
  DiditWebhookPayload,
  DiditWebhookJob,
} from "./types_didit";
import { persistMedia } from "controllers/media";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "DIDIT");

const { didit } = appConfig;
export const DIDIT_EVENT_TYPE_PREFIX = "didit.";

const LIVENESS_SEVERITY: Record<KycStepStatus, number> = {
  [KycStepStatus.VERIFIED]: 0,
  [KycStepStatus.NOT_STARTED]: 1,
  [KycStepStatus.IN_PROGRESS]: 2,
  [KycStepStatus.SUBMITTED]: 3,
  [KycStepStatus.ACTION_REQUIRED]: 4,
  [KycStepStatus.REJECTED]: 5,
};
const DECIDED_STATUSES: string[] = [
  DiditSessionStatus.APPROVED,
  DiditSessionStatus.DECLINED,
  DiditSessionStatus.IN_REVIEW,
  DiditSessionStatus.RESUBMITTED,
];

const ISSUING_COUNTRIES: Record<string, Country> = {
  NGA: Country.NG,
};

export const UNSUPPORTED_COUNTRY_REASON = "document country not supported";

export function verifyDiditSignature({
  rawBody,
  signature,
  previousSignature,
  timestamp,
}: {
  signature?: string;
  previousSignature?: string;
  timestamp?: string;
  rawBody: Buffer;
}) {
  const sentAt = Number(timestamp);
  const now = Date.now() / 1000;
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > 300) {
    throw new RouteError(errors.INVALID_WEBHOOK_EVENT, 401);
  }

  const expected = crypto
    .createHmac("sha256", didit.webhookSecret)
    .update(rawBody)
    .digest("hex");

  if (
    !safeEqualHex(expected, signature) &&
    !safeEqualHex(expected, previousSignature)
  ) {
    throw new RouteError(errors.INVALID_WEBHOOK_EVENT, 401);
  }
}

export async function queueDiditWebhookEvent(
  payload: DiditWebhookPayload,
): Promise<void> {
  const webhookEvent = await WebhookEventEntity.insertData({
    eventId: `didit:${payload.event_id}`,
    eventType: `${DIDIT_EVENT_TYPE_PREFIX}${payload.webhook_type}`,
    payload,
  });

  if (!webhookEvent) {
    logger.info("duplicate didit webhook event, skipping enqueue", {
      eventId: payload.event_id,
      sessionId: payload.session_id,
    });
    return;
  }

  await enqueueDiditWebhookEvent(webhookEvent.id);
}

export async function processDiditWebhookEvent({
  webhookEventId,
}: DiditWebhookJob) {
  const webhookEvent = await WebhookEventEntity.findOneBy({
    id: webhookEventId,
  });
  if (!webhookEvent || webhookEvent.processedAt) return;

  const payload = webhookEvent.payload as unknown as DiditWebhookPayload;
  if (!DECIDED_STATUSES.includes(payload.status)) return;

  const sessionId = payload.session_id;
  const sessionDecision = await getDiditSessionDecision(sessionId);
  const { idDocument, liveness, steps } = await buildVerificationData({
    userId: payload?.vendor_data ?? "unknown",
    sessionId,
    sessionStatus: payload.status,
    sessionDecision,
  });

  const eventAt = new Date(payload.created_at * 1000);
  const updateRecord = async (
    entity: typeof IdDocumentEntity | typeof LivenessCheckEntity,
    set: object,
  ) => {
    const result = await AppDataSource.getRepository(entity)
      .createQueryBuilder()
      .update()
      .set({ ...set, lastEventAt: eventAt })
      .where("provider_session_id = :sessionId", { sessionId })
      .andWhere("(last_event_at IS NULL OR last_event_at <= :eventAt)", {
        eventAt,
      })
      .returning(["id"])
      .execute();
    return (result.raw as { id: string }[])[0]?.id ?? null;
  };

  const recordIds: Record<string, string | null> = {
    [KycSteps.ID_DOCUMENT]: await updateRecord(IdDocumentEntity, idDocument),
    [KycSteps.LIVENESS]: await updateRecord(LivenessCheckEntity, liveness),
  };

  for (const { step, status, reason } of steps) {
    const recordId = recordIds[step];
    if (!recordId) continue;

    await KycStepEntity.createQueryBuilder()
      .update()
      .set({
        status,
        rejectionReason: reason,
        submittedAt: () => "COALESCE(submitted_at, now())",
      })
      .where("step = :step", { step })
      .andWhere("step_id = :recordId", { recordId })
      .execute();
  }

  const userId = payload?.vendor_data as string;
  if (payload.status === DiditSessionStatus.APPROVED && userId) {
    try {
      const { isComplete } = await getKycStatus(userId);
      if (isComplete) {
        await changeUserStatus({ userId, newStatus: UserStatus.ACTIVE });
      }
    } catch (error: any) {
      logger.error("user not activated after identity approval", {
        userId,
        webhookEventId,
        sessionId,
        error: error?.message,
      });
    }
  }

  await WebhookEventEntity.createQueryBuilder()
    .update()
    .set({ processedAt: () => "now()" })
    .where("id = :id", { id: webhookEventId })
    .andWhere("processed_at IS NULL")
    .execute();

  logger.info("didit webhook event processed", {
    webhookEventId,
    sessionId,
    status: payload.status,
    steps: steps.map(({ step, status }) => ({ step, status })),
  });
}

async function buildVerificationData({
  userId,
  sessionId,
  sessionStatus,
  sessionDecision,
}: {
  userId: string;
  sessionId: string;
  sessionStatus: DiditSessionStatus;
  sessionDecision: DiditDecisionResponse;
}) {
  const idVerification = sessionDecision.id_verifications?.[0];
  const livenessCheck = sessionDecision.liveness_checks?.[0];
  const faceMatch = sessionDecision.face_matches?.[0];
  if (!idVerification || !livenessCheck || !faceMatch) {
    logger.error("didit decision missing verification details", {
      sessionId,
      sessionStatus,
      hasIdVerification: !!idVerification,
      hasLivenessCheck: !!livenessCheck,
      hasFaceMatch: !!faceMatch,
    });
    throw new IntegrationError("Incomplete identity verification decision");
  }

  let idStatus = mapSessionStatus(idVerification.status);

  let idReason = rejectionReasons(idStatus, idVerification.warnings ?? []);
  const session_status = mapSessionStatus(sessionStatus);
  const issuingCountry =
    ISSUING_COUNTRIES[idVerification.issuing_state?.toUpperCase() ?? ""];
  if (!issuingCountry) {
    logger.error("didit document country not supported", {
      sessionId,
      issuingState: idVerification.issuing_state,
    });
    throw new IntegrationError(UNSUPPORTED_COUNTRY_REASON);
  }

  const idDocument: Partial<IdDocumentEntity> = {
    providerStatus: session_status,
    issuingCountry,
    ...(idVerification.date_of_issue && {
      issuedOn: new Date(idVerification.date_of_issue),
    }),
    ...(idVerification.expiration_date && {
      expiresOn: new Date(idVerification.expiration_date),
    }),
    ...(idVerification.document_number && {
      docNumber: maskNumber(idVerification.document_number),
      docNumberToken: encryptText(idVerification.document_number),
    }),
  };

  const keyPrefix = `kyc/${userId}/${sessionId}`;
  const copy = (name: string, url?: string) =>
    url
      ? persistMedia({ url, key: `${keyPrefix}/${name}` }).then(
          (file) => file.url,
        )
      : Promise.resolve(undefined);

  if (idStatus === KycStepStatus.VERIFIED) {
    const [front, back, portrait] = await Promise.all([
      copy("front", idVerification.front_image),
      copy("back", idVerification.back_image),
      copy("portrait", idVerification.portrait_image),
    ]);
    Object.assign(idDocument, {
      docFrontUrl: front,
      docBackUrl: back,
      portraitUrl: portrait,
    });
  }

  const livenessStatus = [livenessCheck?.status, faceMatch?.status]
    .filter(Boolean)
    .map(mapSessionStatus)
    .reduce(worse, KycStepStatus.VERIFIED);

  const livenessReason = rejectionReasons(livenessStatus, [
    ...(livenessCheck.warnings ?? []),
    ...(faceMatch.warnings ?? []),
  ]);
  const liveness: Partial<LivenessCheckEntity> = {
    providerStatus: session_status,
    score: livenessCheck.score,
    ...(livenessStatus === KycStepStatus.VERIFIED && {
      faceUrl: await copy("face", livenessCheck.reference_image),
    }),
  };

  return {
    idDocument,
    liveness,
    steps: [
      { step: KycSteps.ID_DOCUMENT, status: idStatus, reason: idReason },
      {
        step: KycSteps.LIVENESS,
        status: livenessStatus,
        reason: livenessReason,
      },
    ],
  };
}

export async function processStaleDiditWebhookEvents(
  olderThanMinutes = 5,
): Promise<void> {
  const stuck = await WebhookEventEntity.getStuckEvents(
    olderThanMinutes,
    DIDIT_EVENT_TYPE_PREFIX,
  );
  for (const event of stuck) {
    await enqueueDiditWebhookEvent(event.id);
  }
  if (stuck.length)
    logger.info("re-enqueued stuck didit events", { count: stuck.length });
}

export function mapSessionStatus(status: string): KycStepStatus {
  return (
    DIDIT_SESSION_STATUS[status as DiditSessionStatus] ??
    KycStepStatus.IN_PROGRESS
  );
}

function rejectionReasons(status: KycStepStatus, warnings: DiditWarning[]) {
  if (
    status !== KycStepStatus.REJECTED &&
    status !== KycStepStatus.ACTION_REQUIRED
  )
    return;
  const reasons = warnings
    .map((warning) => warning?.short_description ?? warning?.risk)
    .filter(Boolean);
  return [...new Set(reasons)].join("; ");
}

function safeEqualHex(expected: string, received?: string): boolean {
  if (!received) return false;

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received.trim().toLowerCase(), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function worse(a: KycStepStatus, b: KycStepStatus): KycStepStatus {
  return LIVENESS_SEVERITY[a] >= LIVENESS_SEVERITY[b] ? a : b;
}
