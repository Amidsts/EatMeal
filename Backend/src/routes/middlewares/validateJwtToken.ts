import { revokeActiveSessions, verifyToken } from "controllers/auth/util_auth";
import { NextFunction, Response, Request } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { TokenExpiredError } from "jsonwebtoken";
import { UserStatus } from "controllers/users/types_users";

// methods a SUSPENDED account may still call (read own data).
const READ_ONLY_METHODS = ["GET", "HEAD", "OPTIONS"];

const logger = createLogger(ModuleType.Middleware, "AUTH");

export const validateJwtToken = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  logger.info("validating jwt token for incoming request", {});
  let token = req.headers["authorization"] as string;
  token = token?.replace("Bearer ", "");

  try {
    if (!token) throw new RouteError(errors.INVALID_TOKEN, 401);

    const decoded = verifyToken({ token });

    if (!decoded.userId || !decoded.sessionId) {
      throw new RouteError(errors.SESSION_EXPIRED, 401);
    }

    const [session, user] = await Promise.all([
      SessionEntity.findOneBy({ id: decoded.sessionId, revoked: false }),
      UserEntity.findOne({
        select: { id: true, role: true, status: true },
        where: { id: decoded.userId },
      }),
    ]);
    if (!session || !user || session.userId !== decoded.userId) {
      throw new RouteError(errors.SESSION_EXPIRED, 401);
    }

    if (session.expiresAt <= new Date()) {
      await revokeActiveSessions({ id: session.id });
      throw new RouteError(errors.SESSION_EXPIRED, 401);
    }

    if (user.status === UserStatus.DEACTIVATED) {
      await revokeActiveSessions({ userId: user.id });
      throw new RouteError(errors.ACCOUNT_DEACTIVATED, 403);
    }

    if (
      user.status === UserStatus.SUSPENDED &&
      !READ_ONLY_METHODS.includes(req.method)
    ) {
      throw new RouteError(errors.ACCOUNT_SUSPENDED, 403);
    }

    (req as IRequest).userId = decoded.userId;
    (req as IRequest).role = user.role;
    (req as IRequest).sessionId = decoded.sessionId;

    return next();
  } catch (err: any) {
    logger.error("error validating jwt token", { err });
    if (err instanceof TokenExpiredError) {
      return next(new RouteError(errors.INVALID_TOKEN, 401));
    }
    next(err);
  }
};
