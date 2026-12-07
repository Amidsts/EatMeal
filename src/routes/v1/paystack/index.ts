// import express, { Router, Request, Response, NextFunction } from "express";
// import { RouteError } from "configs/errors";
// import { asyncWrapper } from "utils/helpers";
// import { queueWebhookEvent, verifyPaystackSignature } from "controllers/paystack";
// import createLogger, { ModuleType } from "utils/logger";

// const logger = createLogger(ModuleType.Route, "WEBHOOK");

// const router = Router();

// router.post(
//   "/callback",
//   express.json({
//     limit: "10mb",
//     // capture the raw bytes for signature verification — HMACs must be
//     // computed over exactly what Paystack sent, not a re-serialized copy
//     verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
//       req.rawBody = Buffer.from(buf);
//     },
//   }),
//   asyncWrapper(
//     async (
//       req: Request & { rawBody?: Buffer },
//       res: Response,
//       _next: NextFunction,
//     ) => {
//       if (!req.rawBody) {
//         throw new RouteError({ message: "Invalid webhook event" }, 401);
//       }

//       const signature = req.headers["x-paystack-signature"];
//       verifyPaystackSignature(req.rawBody, signature);

//       try {
//         await queueWebhookEvent(req.body);
//         res.sendStatus(200);
//       } catch (error) {
//         logger.error("failed to persist paystack webhook event", { error });
//         res.sendStatus(500);
//       }
//     },
//   ),
// );

// export default router;
