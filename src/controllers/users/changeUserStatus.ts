import { RouteError } from "configs/errors";
import { UserStatus } from "controllers/users/types_users";
import {
  revokeSessions,
} from "controllers/auth/util_auth";
import { AppDataSource } from "models/datasource";
import { UserEntity } from "models/users/users.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { EntityManager } from "typeorm";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "ACCOUNT_STATUS");

const TRANSITIONS: Record<UserStatus, UserStatus[]> = {
  [UserStatus.EMAIL_UNVERIFIED]: [UserStatus.DEACTIVATED],
  [UserStatus.ROLE_PENDING]: [UserStatus.DEACTIVATED],
  [UserStatus.PENDING_VERIFICATION]: [
    UserStatus.ACTIVE,
    UserStatus.SUSPENDED,
    UserStatus.DEACTIVATED,
  ],
  [UserStatus.ACTIVE]: [
    UserStatus.PENDING_VERIFICATION,
    UserStatus.SUSPENDED,
    UserStatus.DEACTIVATED,
  ],
  [UserStatus.SUSPENDED]: [UserStatus.ACTIVE, UserStatus.DEACTIVATED],
  [UserStatus.DEACTIVATED]: [],
};

export type ChangeUserStatusParams = {
  userId: string;
  to: UserStatus;
  reason: string;
  actorId?: string | null;
};

export async function changeUserStatus(
  params: ChangeUserStatusParams,
  manager?: EntityManager,
): Promise<{ from: UserStatus; to: UserStatus }> {
  if (!manager) {
    return AppDataSource.transaction((txManager) =>
      changeUserStatus(params, txManager),
    );
  }

  const { userId, to, reason, actorId = null } = params;
  const repo = manager.getRepository(UserEntity);

  const user = await repo.findOne({
    select: { id: true, status: true, role: true },
    where: { id: userId },
  });
  if (!user) throw new RouteError({ message: errors.ACCOUNT_NOT_FOUND }, 404);

  const from = user.status;
  if (!TRANSITIONS[from].includes(to)) {
    throw new RouteError(
      { message: errors.ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED(from, to) },
      409,
    );
  }

  const now = new Date();
  const updated = await repo.update(
    { id: userId, status: from },
    {
      status: to,
      ...(to === UserStatus.ACTIVE ? { activatedAt: now } : {}),
      ...(to === UserStatus.DEACTIVATED ? { deactivatedAt: now } : {}),
    },
  );
  if (updated.affected !== 1) {
    throw new RouteError(
      { message: errors.ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED(from, to) },
      409,
    );
  }

  const payload = { userId, role: user.role, from, to, reason, actorId };
  // TODO: emit account.status_changed / account.activated / account.deactivated via outbox once notifications are built (spec 02 §8, 07 §9)
  if (to === UserStatus.DEACTIVATED) {
    await revokeSessions({ userId }, SessionRevokeReason.DEACTIVATED);
  }

  logger.info("user status changed", payload);
  return { from, to };
}
