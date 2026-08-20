import crypto from "crypto";
import { WebhookEventEntity } from "models/webhookEvent/webhook_event.entity";
import { enqueuePaystackWebhookEvent } from "workers/queues";
import { RouteError } from "configs/errors";
import appConfig from "configs";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "PAYSTACK_WEBHOOK");
const { paystackSecretKey } = appConfig;

export function verifyPaystackSignature(
  rawBody: Buffer,
  signature: string | any,
) {
  const hash = crypto
    .createHmac("sha512", paystackSecretKey)
    .update(rawBody)
    .digest("hex");

  if (hash !== signature) {
    throw new RouteError("Invalid webhook event", 401);
  }
}

/**
 * Webhook handler, ack fast and return.
 * Durably persist the event, then enqueue it for out-of-band processing.
 */
export async function queueWebhookEvent(payload: {
  event: string;
  data: { [key: string]: unknown };
}): Promise<void> {
  const webhookEvent = await WebhookEventEntity.insertIfNotExists({
    eventId: payload.data.id as string,
    eventType: payload.event,
    payload,
  });

  if (!webhookEvent) {
    logger.info("duplicate paystack webhook event, skipping enqueue...", {
      eventId: payload.data.id,
      event: payload.event,
    });
    return;
  }

  await enqueuePaystackWebhookEvent(webhookEvent.id);
}

/**
 * Mitigates the dual-write gap: a row can be durably stored but never
 * enqueued (process crash between the two writes, Redis blip, etc). Re-enqueues
 * anything still unprocessed after `olderThanMinutes`.
 * Not wired to a scheduler yet — call this from a cron/periodic-job runner
 * once one exists in this codebase.
 */
// export async function sweepStuckPaystackWebhookEvents(
//   olderThanMinutes: number = 5,
// ): Promise<void> {
//   const stuck = await WebhookEventEntity.getStuckEvents(olderThanMinutes);
//   if (!stuck.length) return;

//   logger.info("re-enqueueing stuck paystack webhook events", {
//     count: stuck.length,
//   });

//   for (const event of stuck) {
//     await enqueuePaystackWebhookEvent(event.id);
//   }
// }
