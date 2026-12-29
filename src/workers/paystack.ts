import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { processPaystackWebhookEvent } from "controllers/paystack";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PAYSTACK_WEBHOOK");

new Worker(
  "PaystackWebhookEvents",
  async (job) => {
    try {
      switch (job.name) {
        case "paystackWebhookEvent":
          await processPaystackWebhookEvent(job.data);
          break;

        default:
          break;
      }
    } catch (error: any) {
      logger.error("failed to process paystack webhook event", {
        jobId: job.id,
        data: job.data,
        error: error.message,
      });

      throw error
    }
  },
  { connection },
);
