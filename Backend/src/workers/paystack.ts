import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { WebhookEventEntity } from "models/webhookEvent/webhook_event.entity";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PAYSTACK_WEBHOOK");

new Worker(
  "PaystackWebhookEvents",
  async (job) => {
    if (job.name !== "webhookEvent") return;

    const { webhookEventId } = job.data;
    const webhookEvent = await WebhookEventEntity.findOne({
      where: { id: webhookEventId },
    });
    if (!webhookEvent) {
      logger.error("webhook event not found for job", { webhookEventId });
      return;
    }

    logger.info("processing paystack webhook event", {
      webhookEventId,
      eventType: webhookEvent.eventType,
    });

    // TODO: actual reconciliation (verify transaction via Paystack's API rather
    // than trusting the payload directly, update Payment/Order status, credit
    // wallet, etc.) — not implemented yet, no Payment/Wallet models exist.
    // Don't trust event ordering: re-fetch current state from Paystack here
    // rather than assuming this event reflects the latest status.

    await WebhookEventEntity.markProcessed(webhookEvent.id);
  },
  { connection },
);
