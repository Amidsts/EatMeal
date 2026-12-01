import { getUser, revokeSessions } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import { SessionRevokeReason } from "models/session/session.types";

const logger = createLogger(ModuleType.Controller, "ADMIN");

export async function revokeUserSessions({
  adminId,
  userId,
}: {
  adminId: string;
  userId: string;
}) {
  logger.info("admin revoke user sessions request", { adminId, userId });

  await getUser(userId);
  await revokeSessions({ userId }, SessionRevokeReason.ADMIN);

  logger.info("user sessions revoked by admin", { adminId, userId });
  return { message: "All sessions for the user have been revoked" };
}
