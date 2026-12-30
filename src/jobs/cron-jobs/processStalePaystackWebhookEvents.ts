import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { PaystackWebhookEventEntity } from "models/paystackWebhookEvent/paystack_webhook_event.entity";
import createLogger, { ModuleType } from "utils/logger";
import { enqueuePaystackWebhookEvent } from "workers/queues";

const logger = createLogger(ModuleType.Job, "PROCESS_STALE_PAYSTACK_WEBHOOKS");

export async function processStalePaystackWebhookEvents(): Promise<void> {
  const [staleMinutes, maxAgeInDays] = await Promise.all([
    getNumberConfig(ConfigKeys.PAYSTACK_WEBHOOK_STALE_MINUTES, 120),
    getNumberConfig(ConfigKeys.PAYSTACK_WEBHOOK_MAX_AGE_DAYS, 7),
  ]);
  const staleEvents = await PaystackWebhookEventEntity.getStuckEvents(
    staleMinutes,
    maxAgeInDays,
  );
  if (!staleEvents.length) {
    logger.info("no stale paystack webhook", {});
    return;
  }

  logger.info("requeueing stale paystack webhook events", {
    count: staleEvents.length,
  });

  for (const { id } of staleEvents) {
    await enqueuePaystackWebhookEvent(id);
  }
}
