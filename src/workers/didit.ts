import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { processDiditWebhookEvent } from "controllers/didit";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "DIDIT_WEBHOOK");

new Worker(
  "DiditWebhookEvents",
  async (job) => {
    try {
      switch (job.name) {
        case "didItWebhookEvent":
          await processDiditWebhookEvent(job.data);
          break;

        default:
          break;
      }
    } catch (error: any) {
      logger.error("failed to process didit webhook event", {
        jobId: job.id,
        data: job.data,
        error: error.message,
      });

      throw error;
    }
  },
  { connection },
);
