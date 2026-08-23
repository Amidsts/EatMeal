import { RouteError } from "configs/errors";
import { NextFunction, Response, Request } from "express";
import { UserEntity } from "models/users/users.entity";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "PROFILE");

/**
 * Guards routes that need real user identity data (e.g. wallet/bank account
 * creation, which sends firstName/lastName to a payment provider) — distinct
 * from `requireAuth`'s generic "authorization failed", this gives the client
 * an actionable reason.
 */
export const requireCompleteProfile = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const { userId } = req as IRequest;
    const user = await UserEntity.findByParams({ id: userId });

    if (!user || !user.isComplete) {
      logger.info("blocked request: user profile is incomplete", { userId });
      throw new RouteError(
        "Please complete your profile before continuing",
        400,
      );
    }

    next();
  } catch (err) {
    next(err);
  }
};
