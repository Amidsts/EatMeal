import { RouteError } from "configs/errors";
import { UserRole } from "controllers/users/types_users";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "AUTH");

const ROLE_LABEL: Record<UserRole, string> = {
  [UserRole.CUSTOMER]: "a customer",
  [UserRole.COOK]: "a cook",
  [UserRole.RIDER]: "a rider",
  [UserRole.ADMIN]: "an admin",
  [UserRole.SYSTEM]: "a system user",
};

/** Allows the request when the user holds any of the given roles. */
export const ensureUserIs =
  (...allowedRoles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const { userId, role } = req as IRequest;
    if (!role || !allowedRoles.includes(role)) {
      const message = `user is not ${allowedRoles
        .map((allowed) => ROLE_LABEL[allowed])
        .join(" or ")}`;
      logger.info(message, { userId, role });
      return next(new RouteError(message, 403));
    }

    next();
  };
