import Redlock, {
  ExecutionError,
  ResourceLockedError,
  Settings,
  type Lock,
} from "redlock";
import { redisClient } from "configs/redis";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Config, "REDLOCK");

export const redlock = () => {
  const lock = new Redlock([redisClient], {
    // retryCount: 0,
    // retryDelay: 200, // ms between acquire attempts
    // retryJitter: 100, // ms
    driftFactor: 0.01, // The expected clock drift
  });

  lock.on("error", (error) => {
    logger.error("redlock error", { error });
  });

  return lock;
};

/**
 * Manual acquire, for callers that can't express the critical section as a
 * single `.using()` routine (e.g. lock spans multiple request-handler steps).
 * Pair with `releaseRedlock` — always release in a `finally` block.
 */
export async function acquireRedlock(
  lockKey: string,
  durationMs: number = 10000, // 10sec
  settings?: Partial<Settings>,
): Promise<{ acquiredRedlock: Lock; lockExists: boolean }> {
  let acquiredRedlock;
  try {
    acquiredRedlock = await redlock().acquire([lockKey], durationMs, settings);
    return { acquiredRedlock, lockExists: false };
  } catch (error) {
    logger.error("failed to acquire redlock", { lockKey, error });

    if (
      error instanceof ResourceLockedError ||
      error instanceof ExecutionError
    ) {
      logger.info("resource lock already exist", { lockKey });
      return { acquiredRedlock, lockExists: true };
    }

    throw error;
  }
}

export async function releaseRedlock(acquiredLock: Lock): Promise<boolean> {
  if (!acquiredLock) {
    logger.info("releaseRedlock called with no lock, nothing to release", {});
    return false;
  }

  try {
    await acquiredLock.release();
    return true;
  } catch (error) {
    logger.error("failed to release redlock", {
      resources: acquiredLock.resources,
      error,
    });
    return false;
  }
}
