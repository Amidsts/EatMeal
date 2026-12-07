import { SessionEntity } from "models/session/session.entity";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PURGE_SESSIONS");

const RETENTION_DAYS = 30;

/** Deletes long-dead sessions; refresh_tokens cascade. */
export async function purgeSessions(): Promise<void> {
  const result = await SessionEntity.createQueryBuilder()
    .delete()
    .where(`("revoked_at" IS NOT NULL OR "expires_at" < now())`)
    .andWhere(`"updated_at" < now() - make_interval(days => :days)`, {
      days: RETENTION_DAYS,
    })
    .execute();

  logger.info("purged sessions", { count: result.affected ?? 0 });
}
