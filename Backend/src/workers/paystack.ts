import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { processWebhookEvent } from "controllers/paystack";
import { sweepStuckWalletFundings } from "controllers/paystack/funding";
import { sweepStuckDisbursements } from "controllers/disbursement/sweepDisbursements";
import { scheduleMoneySweeps } from "./queues/paystackQueue";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PAYSTACK_WEBHOOK");

new Worker(
  "PaystackWebhookEvents",
  async (job) => {
    try {
      switch (job.name) {
        case "webhookEvent":
          await processWebhookEvent(job.data);
          break;

        case "sweepWalletFundings":
          await sweepStuckWalletFundings();
          break;

        case "sweepDisbursements":
          await sweepStuckDisbursements();
          break;

        default:
          break;
      }
    } catch (error) {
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

scheduleMoneySweeps();
