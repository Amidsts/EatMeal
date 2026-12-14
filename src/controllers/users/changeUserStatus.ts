import { RouteError } from "configs/errors";
import { UserStatus } from "controllers/users/types_users";
import { getUser, revokeSessions } from "controllers/auth/util_auth";
import { UserEntity } from "models/users/users.entity";
import { SessionRevokeReason } from "models/session/session.types";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "ACCOUNT_STATUS");

export type ChangeUserStatusParams = {
  userId: string;
  newStatus: UserStatus;
};

export async function changeUserStatus(
  params: ChangeUserStatusParams,
){
  const { userId, newStatus} = params;

  const user = await getUser(userId)
  if (
    user.status === UserStatus.DEACTIVATED ||
    user.status === newStatus
  ) {
    throw new RouteError(
      {
        message: errors.ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED(user.status, newStatus),
      },
      409,
    );
  }

  const now = new Date();
  const updated = await UserEntity.update(
    { id: userId, status: user.status },
    {
      status: newStatus,
      ...(newStatus === UserStatus.ACTIVE && { activatedAt: now }),
      ...(newStatus === UserStatus.DEACTIVATED && { deactivatedAt: now }),
    },
  );
  if (updated.affected !== 1) {
    logger.warn("user status changed concurrently", {
      userId,
      from: user.status,
      to: newStatus,
    });
    throw new RouteError(
      {
        message: errors.ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED(
          user.status,
          newStatus,
        ),
      },
      409,
    );
  }

  // TODO: emit account.status_changed / account.activated / account.deactivated via outbox once notifications are built (spec 02 §8, 07 §9)

  if (newStatus === UserStatus.DEACTIVATED) {
    await revokeSessions({ userId }, SessionRevokeReason.DEACTIVATED);
  }
}
