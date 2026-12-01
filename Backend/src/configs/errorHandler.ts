import { NextFunction, Request, Response } from "express";
import { handleResponse } from "../utils/response";
import { IntegrationError, RouteError } from "./errors";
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
    error = { message: err.message, statusCode: err.statusCode };
  } else if (err instanceof SyntaxError) {
    error = { message: "Invalid JSON payload", statusCode: 400 };
  } else if (
    err.name === "JsonWebTokenError" ||
    err.message === "invalid token"
  ) {
    logger.error("invalid jwt token", { error: err });
    error = { message: "Invalid auth", statusCode: 401 };
  } else if (
    err.name === "TokenExpiredError" ||
    err.message === "authentication expired"
  ) {
    logger.error("jwt token expired", { error: err });
    error = {
      message: "session expired. Please login again",
      statusCode: 401,
    };
  } else {
    error = {
      message: "Something went wrong, try again later",
      statusCode: 500,
    };
  }

  logger.error("Global error caught", { error, err, message: err.message });
  return handleResponse({
    res,
    status: error.statusCode,
    data: error,
  });
};
