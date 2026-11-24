import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Middleware, "RATE_LIMIT");

export const rateLimitByIp =
  (scope: string, maxRequests: number, windowSeconds: number) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const ip = req.ip || "unknown";
      const key = redisKeys.ipRateLimitKey(ip, scope);

      const count = await redisClient.incr(key);
      if (count === 1) await redisClient.expire(key, windowSeconds);

      if (count > maxRequests) {
        logger.info("ip rate limit exceeded", { scope, ip, count });
        throw new RouteError(errors.TOO_MANY_REQUESTS, 429);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
