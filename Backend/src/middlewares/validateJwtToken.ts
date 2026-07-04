import appConfig from "configs";
import { verifyToken } from "controllers/auth/util_auth";
import { NextFunction, Response, Request } from "express";
import jwt from "jsonwebtoken";
import createLogger, { ModuleType } from "utils/logger";
import { IRequest, IToken } from "utils/types";

const { jwtAccessTokenSecret } = appConfig;
const logger = createLogger(ModuleType.Middleware, "AUTH");

export const validateJwtToken = (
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

    (req as IRequest).userId = decoded.userId;
    (req as IRequest).role = decoded.role;

    logger.info("decoded token", { decoded });
    return next();
  } catch (err: any) {
    logger.error("error validating jwt token", { err });

    next(err);
  }
};
