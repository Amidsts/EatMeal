import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getUser } from "controllers/auth/util_auth";
import {
  getIdentityProviderHandler,
  IdentitySessionMetadata,
} from "controllers/identityProviders";
import { AppDataSource } from "models/datasource";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import {
  IdDocumentType,
  KycSteps,
  KycStepStatus,
  ROLE_KYC_STEPS,
} from "models/kyc/kyc.types";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { In, Not } from "typeorm";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";
import { IdentitySession } from "./types_kyc";
import { IdDocumentEntity } from "models/idDocument/id_document.entity";
import { LivenessCheckEntity } from "models/livenessCheck/liveness_check.entity";

const logger = createLogger(ModuleType.Controller, "KYC");

export async function startIdentityVerification(
  userId: string,
  docType: IdDocumentType,
): Promise<IdentitySession> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `kyc:identity:${userId}`,
    45_000,
  );
  if (lockExists) {
    throw new RouteError(errors.KYC_IDENTITY_VERIFICATION_IN_PROGRESS, 409);
  }

  try {
    const user = await getUser(userId);
    const roleSteps = ROLE_KYC_STEPS[user.role];
    if (
      !roleSteps?.includes(KycSteps.ID_DOCUMENT) ||
      !roleSteps?.includes(KycSteps.LIVENESS)
    ) {
      throw new RouteError(errors.KYC_NOT_REQUIRED, 403);
    }
    const kycSteps = await KycStepEntity.findBy({
      ownerId: userId,
      step: In([KycSteps.ID_DOCUMENT, KycSteps.LIVENESS]),
    });
    if (
      kycSteps.some((row) =>
        [KycStepStatus.SUBMITTED, KycStepStatus.VERIFIED].includes(row.status),
      )
    ) {
      throw new RouteError(errors.KYC_STEP_UNSUPPORTED, 409);
    }

    const idDocument = await IdDocumentEntity.findOne({
      where: {
        userId,
        providerStatus: Not(
          In([KycStepStatus.REJECTED, KycStepStatus.ACTION_REQUIRED]),
        ),
      },
    });
    if (idDocument) {
      throw new RouteError(errors.KYC_ID_DOCUMENT_NOT_REJECTED, 409);
    }

    const { provider, handler } = await getIdentityProviderHandler();
    const session = await handler.startSession({ userId, docType });
    logger.info("identity session started", {
      userId,
      provider,
      sessionId: session.sessionId,
    });
    const metadata: IdentitySessionMetadata = {
      provider,
      sessionId: session.sessionId,
      url: session.url,
      status: session.status,
    };

    const livenessCheck = await LivenessCheckEntity.findOne({
      where: { userId },
      select: { id: true },
    });
    const livenessCheckId = livenessCheck?.id;
    await AppDataSource.transaction(async (manager) => {
      const idDocument = await manager.insert(IdDocumentEntity, {
        userId,
        providerSessionId: session.sessionId,
        docType,
        provider,
        providerStatus: session.status,
        metadata,
      });

      const liveness = await manager.save(LivenessCheckEntity, {
        id: livenessCheckId,
        userId,
        providerSessionId: session.sessionId,
        provider,
        providerStatus: session.status,
        metadata,
      });

      const stepIds: [KycSteps, string][] = [
        [KycSteps.ID_DOCUMENT, idDocument.identifiers[0].id],
        [KycSteps.LIVENESS, liveness.id],
      ];
      for (const [step, stepId] of stepIds) {
        const updated = await manager
          .createQueryBuilder()
          .update(KycStepEntity)
          .set({
            stepId,
            status: KycStepStatus.IN_PROGRESS,
          })
          .where("owner_id = :userId", { userId })
          .andWhere("step = :step", { step })
          .execute();
        if (!updated.affected) {
          await manager.insert(KycStepEntity, {
            ownerId: userId,
            step,
            stepId,
            status: KycStepStatus.IN_PROGRESS,
          });
        }
      }
    });

    return {
      url: session.url,
      sessionToken: session.sessionToken,
      status: session.status,
    };
  } catch (error: any) {
    if (error?.code === "23505") {
      logger.warn("identity verification unique violation", {
        userId,
        constraint: error?.constraint,
      });
      throw new RouteError(errors.KYC_STEP_IN_PROGRESS, 409);
    }
    throw error;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function getKycStatus(userId: string) {
  const user = await getUser(userId);
  const requiredSteps = ROLE_KYC_STEPS[user.role];
  if (!requiredSteps) {
    return {
      steps: [],
      isComplete: true,
    };
  }

  const kycSteps = await KycStepEntity.findBy({
    ownerId: userId,
    status: KycStepStatus.VERIFIED,
  });

  return {
    steps: kycSteps,
    isComplete: kycSteps.length === requiredSteps.length,
  };
}

export async function updateKitchenPhotos(
  userId: string,
  kitchenPhotoUrls: string[],
) {
  if (!kitchenPhotoUrls.length) {
    throw new RouteError(errors.KITCHEN_PHOTOS_REQUIRED, 400);
  }
  const user = await getUser(userId);
  const roleSteps = ROLE_KYC_STEPS[user.role];
  if (!roleSteps?.includes(KycSteps.KITCHEN_PHOTOS)) {
    throw new RouteError(errors.KYC_NOT_REQUIRED, 403);
  }

  let cookProfile = await CookProfileEntity.findOneBy({ userId });
  const kitchenPhotosStep = await KycStepEntity.findOneBy({
    ownerId: userId,
    step: KycSteps.KITCHEN_PHOTOS,
  });
  //TODO: move image to GCS
  //TODO: allow admin to manually approve the Kitchen photos so kyc step is in SUBMITED for this flow
  try {
    cookProfile = await CookProfileEntity.save({
      id: cookProfile?.id,
      kitchenPhotoUrls,
      userId,
    });
    const step = await KycStepEntity.save({
      id: kitchenPhotosStep?.id,
      ownerId: userId,
      step: KycSteps.KITCHEN_PHOTOS,
      stepId: cookProfile.id,
      status: KycStepStatus.VERIFIED,
    });

    logger.info("kitchen photos updated", {
      userId,
      count: kitchenPhotoUrls.length,
      status: step.status,
    });
    return { kitchenPhotoUrls, step };
  } catch (error: any) {
    if (error?.code === "23505") {
      throw new RouteError(errors.KYC_STEP_IN_PROGRESS, 409);
    }
    throw error;
  }
}
