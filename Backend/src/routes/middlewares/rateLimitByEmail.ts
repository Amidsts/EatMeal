import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Middleware, "RATE_LIMIT");

/** Must run after validateInput so req.body.email is normalised. */
export const rateLimitByEmail =
  (scope: string, maxRequests: number, windowSeconds: number = 60 * 30) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const email = req.body?.email as string | undefined;
      if (!email) throw new RouteError({ message: errors.EMAIL_REQUIRED }, 400);

      const key = redisKeys.emailRateLimitKey(email, scope);

      const count = await redisClient.incr(key);
      if (count === 1) await redisClient.expire(key, windowSeconds);

      if (count > maxRequests) {
        logger.info("email rate limit exceeded", { scope, email, count });
        throw new RouteError({ message: errors.TOO_MANY_REQUESTS }, 429);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
