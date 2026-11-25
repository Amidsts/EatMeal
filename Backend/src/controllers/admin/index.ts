import { getUser, revokeActiveSessions } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "ADMIN");

export async function adminRevokeUserSessions({
  adminId,
  userId,
}: {
  adminId: string;
  userId: string;
}) {
  logger.info("admin revoke user sessions request", { adminId, userId });

  await getUser(userId);
  await revokeActiveSessions({ userId });

  logger.info("user sessions revoked by admin", { adminId, userId });
  return { message: "All sessions for the user have been revoked" };
}
