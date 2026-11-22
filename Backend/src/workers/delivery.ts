import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import {
  expireOffer,
  dispatchAfterDeclinedOffer,
} from "controllers/delivery";
import { DeliveryJob } from "./queues";
import createLogger, { ModuleType } from "utils/logger";
import { dispatchNextOffer } from "controllers/delivery/dispatchCandidate";

const logger = createLogger(ModuleType.Job, "DELIVERY");

new Worker(
  "Delivery",
  async (job) => {
    switch (job.name) {
      case DeliveryJob.DISPATCH_OFFER:
        if (job.data.afterOfferId) {
          await dispatchAfterDeclinedOffer(job.data.afterOfferId);
        } else {
          await dispatchNextOffer(
            job.data.deliveryId,
            job.data.expectedCycle ?? undefined,
          );
        }
        break;

      case DeliveryJob.OFFER_EXPIRED:
        await expireOffer(job.data.offerId);
        break;

      case DeliveryJob.DELIVERY_COMPLETED:
         logger.info("delivery completed event received", { deliveryId: job.data.deliveryId });
        break;

      default:
        break;
    }
  },
  { connection },
).on("failed", (job, error) => {
  logger.error("failed to process delivery job", {
    jobId: job?.id,
    jobName: job?.name,
    attemptsMade: job?.attemptsMade,
    error: error.message,
  });
});
