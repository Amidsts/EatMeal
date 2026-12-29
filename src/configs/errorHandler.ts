import { NextFunction, Request, Response } from "express";
import { handleResponse } from "../utils/response";
import { IntegrationError, RouteError } from "./errors";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Config, "app");

export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  let error;

  if (err instanceof RouteError) {
    error = { code: err.code, message: err.message, statusCode: err.statusCode };
  } else if (err instanceof IntegrationError) {
    error = { code: err.code, message: err.message, statusCode: err.statusCode };
  } else if (err instanceof SyntaxError) {
    error = { ...errors.INVALID_JSON, statusCode: 400 };
  } else if (
    err.name === "JsonWebTokenError" ||
    err.message === "invalid token"
  ) {
    logger.error("invalid jwt token", { error: err });
    error = { code: errors.INVALID_TOKEN.code, message: "Invalid auth", statusCode: 401 };
  } else if (
    err.name === "TokenExpiredError" ||
    err.message === "authentication expired"
  ) {
    logger.error("jwt token expired", { error: err });
    error = { ...errors.SESSION_EXPIRED, statusCode: 401 };
  } else {
    error = { ...errors.INTERNAL_ERROR, statusCode: 500 };
  }

  logger.error("Global error caught", { error, err, message: err.message });
  return handleResponse({
    res,
    status: error.statusCode,
    data: error,
  });
};
