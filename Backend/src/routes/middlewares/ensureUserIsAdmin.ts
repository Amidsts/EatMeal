import { RouteError } from "configs/errors";
import { UserRole } from "controllers/users/types_users";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "AUTH");
export const ensureUserIsAdmin = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const { userId, role } = req as IRequest;
    logger.info("checking if user is an admin", { userId, role });

    if (!role || role !== UserRole.ADMIN) {
      logger.info("user is not an admin", { userId, role });
      throw new RouteError("user is not an admin", 403);
    }

    next();
  } catch (err) {
    next(err);
  }
};
