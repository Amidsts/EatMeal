import { RouteError } from "configs/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { NextFunction, Request, Response } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { IRequest } from "utils/types";

const logger = createLogger(ModuleType.Middleware, "AUTH");

const OPERATING_STATUSES = [UserStatus.ACTIVE, UserStatus.SUSPENDED];
//TODO: decide if to remove OPERATING_STATUSES from ONBOARDING_STATUSES
const ONBOARDING_STATUSES = [
  ...OPERATING_STATUSES,
  UserStatus.PENDING_VERIFICATION,
];

/** Allows the request when the user holds any of the given roles. */
export const ensureUserIs = (...allowedRoles: UserRole[]) =>
  guard(allowedRoles, OPERATING_STATUSES);

export const ensureUserIsOnboarding = (...allowedRoles: UserRole[]) =>
  guard(allowedRoles, ONBOARDING_STATUSES);

const guard =
  (allowedRoles: UserRole[], allowedStatuses: UserStatus[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const { userId, role, status } = req as IRequest;
    if (!role || !allowedRoles.includes(role)) {
      const message = `user is not allowed`;
      logger.info(message, { userId, role });
      return next(new RouteError({ message: message }, 403));
    }

    if (!status || !allowedStatuses.includes(status)) {
      logger.info("account not active for this route", {
        userId,
        role,
        status,
      });
      return next(new RouteError(errors.ACCOUNT_NOT_ACTIVE, 403));
    }

    next();
  };
