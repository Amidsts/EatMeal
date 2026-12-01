import { In } from "typeorm";
import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { AppDataSource } from "models/datasource";
import { KycSubmissionEntity } from "models/kycSubmission/kyc_submission.entity";
import { UserEntity } from "models/users/users.entity";
import {
  GovernmentIdType,
  KycStatus,
} from "models/kycSubmission/kyc_submission.types";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { VehicleType } from "models/address/address.types";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { getUser } from "controllers/auth/util_auth";
import { changeUserStatus } from "controllers/users/changeUserStatus";
import { encryptKycValue, decryptKycValue } from "utils/crypto";
import { handlePaginate } from "utils";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "KYC");

/** A user has at most one submission in these statuses (partial unique index). */
const ACTIVE_STATUSES = [
  KycStatus.PENDING,
  KycStatus.IN_PROGRESS,
  KycStatus.COMPLETED,
];
/** Statuses in which the user can still change the submission's data. */
const EDITABLE_STATUSES = [KycStatus.PENDING, KycStatus.IN_PROGRESS];

export const MIN_KITCHEN_PHOTOS = 2;

type SubmissionField = keyof KycSubmissionEntity;

/** Columns that must be filled before a submission becomes COMPLETED. */
export function requiredFields(
  role: UserRole,
  vehicleType?: VehicleType | null,
): SubmissionField[] {
  const common: SubmissionField[] = [
    "governmentIdType",
    "governmentIdLast4",
    "selfieMediaId",
  ];
  if (role === UserRole.COOK) {
    return [...common, "kitchenPhotoMediaIds", "pickupAddress"];
  }
  const fields: SubmissionField[] = [...common, "vehicleType"];
  if (vehicleType !== VehicleType.BICYCLE) fields.push("plateNumber");
  return fields;
}

export function isKycComplete(
  submission: Partial<KycSubmissionEntity>,
  role: UserRole,
): boolean {
  return requiredFields(role, submission.vehicleType).every((field) =>
    field === "kitchenPhotoMediaIds"
      ? (submission.kitchenPhotoMediaIds ?? []).length >= MIN_KITCHEN_PHOTOS
      : !!submission[field],
  );
}

function notFound() {
  return new RouteError({ message: errors.KYC_SUBMISSION_NOT_FOUND }, 404);
}

function notEditable() {
  return new RouteError(errors.KYC_NOT_EDITABLE, 409);
}

async function getRoleProfile(userId: string, role: UserRole) {
  return role === UserRole.COOK
    ? CookProfileEntity.findOneBy({ userId })
    : RiderProfileEntity.findOneBy({ userId });
}

export async function getKycRequirements(userId: string) {
  const user = await getUser(userId);
  const active = await KycSubmissionEntity.findOne({
    select: { id: true, vehicleType: true },
    where: { userId, status: In(ACTIVE_STATUSES) },
  });
  return {
    role: user.role,
    fields: requiredFields(user.role!, active?.vehicleType).map((field) =>
      field === "governmentIdLast4" ? "governmentIdNumber" : field,
    ),
    minKitchenPhotos: user.role === UserRole.COOK ? MIN_KITCHEN_PHOTOS : 0,
  };
}

export async function listKycSubmissions(userId: string) {
  return KycSubmissionEntity.find({
    where: { userId },
    order: { createdAt: "DESC" },
  });
}

export async function getCurrentKycSubmission(userId: string) {
  const submission = await KycSubmissionEntity.findOne({
    where: { userId },
    order: { createdAt: "DESC" },
  });
  if (!submission) throw notFound();
  return submission;
}

/**
 * Writes one piece of KYC data to the user's active submission, creating it
 * (PENDING) when there is none. The submission then becomes IN_PROGRESS, or
 * COMPLETED once every required column for the user's role is filled.
 * COMPLETED locks it until an admin approves or rejects it.
 */
async function updateKycData(
  userId: string,
  changes: Partial<KycSubmissionEntity>,
) {
  const user = await getUser(userId);
  if (user.status !== UserStatus.PENDING_VERIFICATION) {
    throw new RouteError(errors.KYC_ALREADY_APPROVED, 409);
  }

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `kyc:update:${userId}`,
  );
  if (lockExists) {
    throw new RouteError({ message: errors.KYC_UPDATE_IN_PROGRESS }, 409);
  }

  try {
    await AppDataSource.transaction(async (manager) => {
      const repo = manager.getRepository(KycSubmissionEntity);

      let submission = await repo.findOneBy({
        userId,
        status: In(ACTIVE_STATUSES),
      });
      if (submission?.status === KycStatus.COMPLETED) throw notEditable();
      if (!submission) {
        try {
          submission = await repo.save(repo.create({ userId }));
        } catch (error: any) {
          if (error?.code === "23505") {
            throw new RouteError(
              { message: errors.KYC_SUBMISSION_IN_PROGRESS },
              409,
            );
          }
          throw error;
        }
      }

      const complete = isKycComplete(
        { ...submission, ...changes },
        user.role!,
      );
      const updated = await repo.update(
        { id: submission.id, status: In(EDITABLE_STATUSES) },
        {
          ...changes,
          status: complete ? KycStatus.COMPLETED : KycStatus.IN_PROGRESS,
          ...(complete ? { submittedAt: new Date() } : {}),
        },
      );
      if (updated.affected !== 1) throw notEditable();

      if (complete) {
        // TODO: emit kyc.submitted via outbox once notifications are built (spec 02 §8, 07 §9)
        logger.info("kyc submission completed", {
          userId,
          submissionId: submission.id,
        });
      }
    });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }

  return getCurrentKycSubmission(userId);
}

export async function setKycGovernmentDocument(
  userId: string,
  {
    governmentIdType,
    governmentIdNumber,
  }: { governmentIdType: GovernmentIdType; governmentIdNumber: string },
) {
  logger.info("kyc government document update", { userId, governmentIdType });
  const normalised = governmentIdNumber.replace(/\s+/g, "").toUpperCase();
  return updateKycData(userId, {
    governmentIdType,
    governmentIdNumberEncrypted: encryptKycValue(normalised),
    governmentIdLast4: normalised.slice(-4).padStart(4, "*"),
  });
}

export async function setKycSelfie(userId: string, mediaId: string) {
  logger.info("kyc selfie update", { userId });
  return updateKycData(userId, { selfieMediaId: mediaId });
}

export async function setKycKitchenPhotos(userId: string, mediaIds: string[]) {
  logger.info("kyc kitchen photos update", { userId, count: mediaIds.length });
  return updateKycData(userId, { kitchenPhotoMediaIds: mediaIds });
}

export async function setKycPickupAddress(
  userId: string,
  pickupAddress: string,
) {
  logger.info("kyc pickup address update", { userId });
  return updateKycData(userId, { pickupAddress });
}

export async function setKycVehicleType(
  userId: string,
  vehicleType: VehicleType,
) {
  logger.info("kyc vehicle type update", { userId, vehicleType });
  return updateKycData(userId, { vehicleType });
}

export async function setKycPlateNumber(userId: string, plateNumber: string) {
  logger.info("kyc plate number update", { userId });
  return updateKycData(userId, { plateNumber });
}

export async function getKycSubmissions({
  status = KycStatus.COMPLETED,
  page,
  perPage,
}: {
  status?: KycStatus;
  page?: number;
  perPage?: number;
}) {
  const { skip, limit, meta } = handlePaginate({ page, per_page: perPage });
  const [submissions, count] = await KycSubmissionEntity.findAndCount({
    where: { status },
    relations: { user: true },
    order: { submittedAt: "ASC", createdAt: "ASC" },
    skip,
    take: limit,
  });
  return { submissions, meta: meta(count) };
}

export async function adminGetKycSubmission(
  adminId: string,
  submissionId: string,
) {
  const submission = await KycSubmissionEntity.createQueryBuilder("submission")
    .addSelect("submission.governmentIdNumberEncrypted")
    .leftJoinAndSelect("submission.user", "user")
    .where("submission.id = :submissionId", { submissionId })
    .getOne();
  if (!submission) throw notFound();

  logger.info("admin viewed kyc submission", { adminId, submissionId });

  const { governmentIdNumberEncrypted, ...rest } = submission;
  return {
    ...rest,
    governmentIdNumber: governmentIdNumberEncrypted
      ? decryptKycValue(governmentIdNumberEncrypted)
      : null,
    profile: await getRoleProfile(submission.userId, submission.user.role),
  };
}

export async function approveKycSubmission(
  adminId: string,
  submissionId: string,
) {
  logger.info("approve kyc submission request", { adminId, submissionId });

  const submission = await KycSubmissionEntity.findOne({
    where: { id: submissionId },
    relations: { user: true },
  });
  if (!submission) throw notFound();

  await AppDataSource.transaction(async (manager) => {
    const updated = await manager
      .getRepository(KycSubmissionEntity)
      .update(
        { id: submissionId, status: KycStatus.COMPLETED },
        { status: KycStatus.APPROVED, reviewedBy: adminId },
      );
    if (updated.affected !== 1) {
      throw new RouteError({ message: errors.KYC_NOT_PENDING }, 409);
    }

    const profileEntity =
      submission.user.role === UserRole.COOK
        ? CookProfileEntity
        : RiderProfileEntity;
    await manager
      .getRepository(profileEntity)
      .update({ userId: submission.userId }, { verifiedAt: new Date() });

    const user = await manager.getRepository(UserEntity).findOneOrFail({
      select: { id: true, status: true },
      where: { id: submission.userId },
    });
    if (user.status === UserStatus.PENDING_VERIFICATION) {
      await changeUserStatus(
        {
          userId: submission.userId,
          to: UserStatus.ACTIVE,
          reason: "KYC_APPROVED",
          actorId: adminId,
        },
        manager,
      );
    }

    // TODO: emit kyc.approved via outbox once notifications are built (spec 02 §8, 07 §9)
  });

  logger.info("kyc submission approved", { adminId, submissionId });
  return KycSubmissionEntity.findOneBy({ id: submissionId });
}

export async function rejectKycSubmission(
  adminId: string,
  submissionId: string,
  { note }: { note: string },
) {
  logger.info("reject kyc submission request", { adminId, submissionId });

  const submission = await KycSubmissionEntity.findOneBy({ id: submissionId });
  if (!submission) throw notFound();

  const updated = await KycSubmissionEntity.update(
    { id: submissionId, status: KycStatus.COMPLETED },
    { status: KycStatus.REJECTED, reviewedBy: adminId, rejectionNote: note },
  );
  if (updated.affected !== 1) {
    throw new RouteError({ message: errors.KYC_NOT_PENDING }, 409);
  }

  // TODO: emit kyc.rejected via outbox once notifications are built (spec 02 §8, 07 §9)
  logger.info("kyc submission rejected", { adminId, submissionId });
  return KycSubmissionEntity.findOneBy({ id: submissionId });
}
