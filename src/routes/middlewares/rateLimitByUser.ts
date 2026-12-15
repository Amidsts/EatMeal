import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "RATE_LIMIT");

export const rateLimitByUser =
  (scope: string, maxRequests: number, windowSeconds: number = 60) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const { userId } = req as IRequest;
      if (!userId) throw new RouteError({ message: errors.INVALID_TOKEN }, 401);

      const key = redisKeys.userRateLimitKey(userId, scope);

      const count = await redisClient.incr(key);
      if (count === 1) await redisClient.expire(key, windowSeconds);

      if (count > maxRequests) {
        logger.info("user rate limit exceeded", { scope, userId, count });
        throw new RouteError({ message: errors.TOO_MANY_REQUESTS }, 429);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
