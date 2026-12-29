import cors from "cors";
import cookieParser from "cookie-parser";
import express, { Response, Request, NextFunction } from "express";
import helmet from "helmet";

import { v1Routes } from "../routes";
import appConfig from ".";
import { errorHandler } from "./errorHandler";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";

const app = express();

const { allowedOrigins: origin } = appConfig;
const logger = createLogger(ModuleType.Config, "app");

app
  .use(cors({ origin, credentials: true }))
  .use(cookieParser())
  .use((req: Request, res: Response, next: NextFunction) => {
    // the webhook route parses its own body (it needs the raw bytes for
    // signature verification).
    if (req.originalUrl.startsWith("/v1/webhook/")) return next();
    return express.json({ limit: "10mb" })(req, res, next);
  })
  .use(express.urlencoded({ limit: "10mb", extended: true }))
  .use(helmet());

app.get("/", (_req, res) => {
  res.json({ message: "welcome! Testing..." });
});

app
  .use("/v1", v1Routes)
  .use(errorHandler)
  .use((_req: Request, res: Response) => {
    // Catch-all 404 handler
    logger.info("404 Not Found", { url: _req.originalUrl });
    res.status(404).json(errors.ROUTE_NOT_FOUND);
  });

export default app;
