import { RouteError } from "configs/errors";
import { UserRole } from "controllers/users/types_users";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "AUTH");
export const ensureUserIsACook = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const { userId, role } = req as IRequest;
    logger.info("checking if user is a cook", {
      userId,
      role,
    });

    if (!role || role !== UserRole.COOK) {
      logger.info("user is not a cook", { userId, role });
      throw new RouteError("user is not a cook");
    }

    next();
  } catch (err) {
    next(err);
  }
};
