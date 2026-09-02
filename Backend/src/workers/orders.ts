import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { releaseExpiredOrderInventory } from "controllers/orders";
import { scheduleOrderExpirySweep } from "./queues/orderQueue";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "ORDER_EXPIRY");

new Worker(
  "OrderExpiry",
  async (job) => {
    switch (job.name) {
      case "expireOrders":
        await releaseExpiredOrderInventory();
        break;

      default:
        break;
    }
  },
  { connection },
).on("failed", (job, error) => {
  logger.error("failed to process order expiry sweep", {
    jobId: job?.id,
    error: error.message,
  });
});

scheduleOrderExpirySweep();
