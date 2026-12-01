import { randomBytes } from "crypto";
import { LessThanOrEqual } from "typeorm";
import { RouteError } from "configs/errors";
import { sendInvitationEmail } from "configs/mailgun/emailTemplates";
import { AppDataSource } from "models/datasource";
import {
  AdminInvitationEntity,
  InvitationStatus,
} from "models/adminInvitation/admin_invitation.entity";
import { UserEntity } from "models/users/users.entity";
import { SessionDevice } from "models/session/session.types";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { hashToken, prepareLoginToken } from "controllers/auth/util_auth";
import { getArrayConfig, getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { handlePaginate } from "utils";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "INVITATIONS");

const HOUR_MS = 60 * 60 * 1000;

export async function createInvitation(adminId: string, email: string) {
  logger.info("create invitation request", { adminId, email });
  const allowed = await getArrayConfig<string>(
    ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
    [],
  );
  if (!allowed.includes(adminId)) {
    logger.info("admin not whitelisted for invitations", { adminId });
    throw new RouteError({ message: errors.INVITATION_NOT_ALLOWED }, 403);
  }

  if (await UserEntity.exists({ where: { email } })) {
    throw new RouteError(errors.INVITATION_EMAIL_IN_USE, 409);
  }
  await AdminInvitationEntity.update(
    {
      email,
      expiresAt: LessThanOrEqual(new Date()),
    },
    { status: InvitationStatus.EXPIRED },
  );

  const ttlHours = await getNumberConfig(
    ConfigKeys.AUTH_ADMIN_INVITE_TTL_HOURS,
    72,
  );
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ttlHours * HOUR_MS);

  try {
    const invitation = await AppDataSource.transaction(async (manager) => {
      const invitation = await manager.getRepository(AdminInvitationEntity).save({
        email,
        invitedBy: adminId,
        tokenHash: hashToken(token),
        expiresAt,
      });
      // TODO: emit admin.invited via outbox once notifications are built (spec 02 §8, 07 §9)

      await sendInvitationEmail(email, token, expiresAt);
      return invitation;
    });

    logger.info("invitation created", { adminId, invitationId: invitation.id });
    const { tokenHash: _omit, ...safe } = invitation;
    return safe;
  } catch (error: any) {
    if (error?.code === "23505") {
      throw new RouteError({ message: errors.INVITATION_ALREADY_PENDING }, 409);
    }
    throw error;
  }
}

export async function listInvitations({
  status,
  page,
  perPage,
}: {
  status?: InvitationStatus;
  page?: number;
  perPage?: number;
}) {
  await AdminInvitationEntity.update(
    {
      status: InvitationStatus.PENDING,
      expiresAt: LessThanOrEqual(new Date()),
    },
    { status: InvitationStatus.EXPIRED },
  );
  const { skip, limit, meta } = handlePaginate({ page, per_page: perPage });
  const [invitations, count] = await AdminInvitationEntity.findAndCount({
    where: status ? { status } : {},
    order: { createdAt: "DESC" },
    skip,
    take: limit,
  });
  return { invitations, meta: meta(count) };
}

export async function revokeInvitation(adminId: string, invitationId: string) {
  logger.info("revoke invitation request", { adminId, invitationId });
  const allowed = await getArrayConfig<string>(
    ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
    [],
  );
  if (!allowed.includes(adminId)) {
    logger.info("admin not whitelisted for invitations", { adminId });
    throw new RouteError({ message: errors.INVITATION_NOT_ALLOWED }, 403);
  }

  const result = await AdminInvitationEntity.update(
    { id: invitationId, status: InvitationStatus.PENDING },
    { status: InvitationStatus.REVOKED, revokedBy: adminId },
  );
  if (result.affected !== 1) throw new RouteError(errors.INVITATION_INVALID, 404);

  return AdminInvitationEntity.findOneBy({ id: invitationId });
}

async function findValidInvitation(token: string) {
  const invitation = await AdminInvitationEntity.findOneBy({
    tokenHash: hashToken(token),
  });
  if (
    !invitation ||
    invitation.status !== InvitationStatus.PENDING ||
    invitation.expiresAt <= new Date()
  ) {
    throw new RouteError(errors.INVITATION_INVALID, 404);
  }
  return invitation;
}

export async function getInvitationByToken(token: string) {
  const invitation = await findValidInvitation(token);
  return { email: invitation.email, expiresAt: invitation.expiresAt };
}

export async function acceptInvitation({
  token,
  firstName,
  lastName,
  phoneNumber,
  device,
}: {
  token: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  device: SessionDevice;
}) {
  const tokenHash = hashToken(token);

  let userId: string;
  try {
    userId = await AppDataSource.transaction(async (manager) => {
      const invitation = await manager
        .getRepository(AdminInvitationEntity)
        .createQueryBuilder("invitation")
        .setLock("pessimistic_write")
        .where("invitation.token_hash = :tokenHash", { tokenHash })
        .getOne();
      if (
        !invitation ||
        invitation.status !== InvitationStatus.PENDING ||
        invitation.expiresAt <= new Date()
      ) {
        throw new RouteError(errors.INVITATION_INVALID, 404);
      }

      const userRepo = manager.getRepository(UserEntity);
      if (await userRepo.exists({ where: { email: invitation.email } })) {
        throw new RouteError(errors.INVITATION_EMAIL_IN_USE, 409);
      }

      const now = new Date();
      const user = await userRepo.save({
        email: invitation.email,
        firstName,
        lastName,
        phoneNumber,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: now,
        activatedAt: now,
      });

      await manager.getRepository(AdminInvitationEntity).update(
        { id: invitation.id },
        { status: InvitationStatus.ACCEPTED, acceptedUserId: user.id, acceptedAt: now },
      );
      return user.id;
    });
  } catch (error: any) {
    //check user.phoneNumber !== phoneNumber
    // if (error?.code === "23505") {
    //   if (error?.constraint === "UQ_users_phone_number") {
    //     throw new RouteError(errors.AUTH_PHONE_TAKEN, 409);
    //   }
    //   throw new RouteError(errors.INVITATION_EMAIL_IN_USE, 409);
    // }
    throw error;
  }

  logger.info("invitation accepted", { userId });
  const user = await UserEntity.findOneByOrFail({ id: userId });
  return { user, onboardingSteps: [], ...(await prepareLoginToken(user, device)) };
}
