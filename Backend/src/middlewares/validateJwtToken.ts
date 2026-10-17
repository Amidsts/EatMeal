import appConfig from "configs";
import { revokeSession, verifyToken } from "controllers/auth/util_auth";
import { NextFunction, Response, Request } from "express";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest } from "utils/types";
import { SessionEntity } from "models/session/session.entity";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";

const { jwtAccessTokenSecret } = appConfig;
const logger = createLogger(ModuleType.Middleware, "AUTH");

export const validateJwtToken = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  logger.info("validating jwt token for incoming request", {});
  let token = req.headers["authorization"] as string;
  token = token?.replace("Bearer ", "");

  if (!token) return next();
  logger.info("found token, validating...", {});
  try {
    const decoded = verifyToken({ token, secret: jwtAccessTokenSecret });

    if (!decoded.userId || !decoded.sessionId) {
      throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);
    }

    const session = await SessionEntity.findOneBy({
      id: decoded.sessionId,
    });
    if (!session || session.userId !== decoded.userId || !session.isActive) {
      throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);
    }

    if (session.expiresAt <= new Date()) {
      await revokeSession(session.id);
      throw new RouteError(errors.SESSION_EXPIRED_MESSAGE, 401);
    }

    (req as IRequest).userId = decoded.userId;
    (req as IRequest).role = decoded.role;
    (req as IRequest).sessionId = decoded.sessionId;

    return next();
  } catch (err: any) {
    logger.error("error validating jwt token", { err });

    next(err);
  }
};
