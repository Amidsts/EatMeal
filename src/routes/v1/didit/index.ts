import express, { Router, Request, Response, NextFunction } from "express";
import { RouteError } from "configs/errors";
import {
  queueDiditWebhookEvent,
  verifyDiditSignature,
} from "controllers/didit";
import { asyncWrapper } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Route, "DIDIT_WEBHOOK");
const router = Router();

router.post(
  "/",
  express.json({
    limit: "1mb",
    verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  }),
  asyncWrapper(
    async (
      req: Request & { rawBody?: Buffer },
      res: Response,
      _next: NextFunction,
    ) => {
      logger.info("didit webhook payload: ", { reqPayload: req.rawBody });
      if (!req.rawBody) {
        throw new RouteError(errors.INVALID_WEBHOOK_EVENT, 401);
      }

      verifyDiditSignature({
        rawBody: req.rawBody,
        signature: req.header("x-signature"),
        previousSignature: req.header("x-signature-previous"),
        timestamp: req.header("x-timestamp"),
      });

      if (!req.body?.event_id || !req.body?.session_id) {
        logger.info("invalid request body", { reqBody: req.body });
        res.sendStatus(200);
        return;
      }

      try {
        await queueDiditWebhookEvent(req.body);
        res.sendStatus(200);
      } catch (error: any) {
        logger.error("failed to persist didit webhook event", {
          error: error?.message,
        });
        res.sendStatus(500);
      }
    },
  ),
);

export default router;
