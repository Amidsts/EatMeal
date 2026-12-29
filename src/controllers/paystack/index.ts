import crypto from "crypto";
import { PaystackWebhookEventEntity } from "models/paystackWebhookEvent/webhook_event.entity";
import { enqueuePaystackWebhookEvent } from "workers/queues";
import { RouteError } from "configs/errors";
import appConfig from "configs";
import { processChargeEvent } from "./funding";
import {
  PaystackChargeWebhookEvent,
  PaystackTransferWebhookEvent,
  PaystackWebhookEvent,
} from "./types_paystack";
import { processTransferEvent } from "controllers/payout/processTransferEvent";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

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
    throw new RouteError(errors.INVALID_WEBHOOK_EVENT, 401);
  }
}

/**
 * Webhook handler, ack fast and return.
 * Durably persist the event, then enqueue it for out-of-band processing.
 */
export async function queuePaystackWebhookEvent(
  payload: PaystackWebhookEvent & { data: { id: number } },
): Promise<void> {
  const webhookEvent = await PaystackWebhookEventEntity.insertData({
    // Paystack's data.id is numeric; webhook_events.event_id is varchar
    eventId: String(payload.data.id),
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
// export async function processStalePaystackWebhookEvents(
//   olderThanMinutes: number = 5,
// ): Promise<void> {
//   const stuck = await PaystackWebhookEventEntity.getStuckEvents(olderThanMinutes);
//   if (!stuck.length) return;

//   logger.info("re-enqueueing stuck paystack webhook events", {
//     count: stuck.length,
//   });

//   for (const event of stuck) {
//     await enqueuePaystackWebhookEvent(event.id);
//   }
// }

export async function processPaystackWebhookEvent(data: {
  webhookEventId: string;
}): Promise<void> {
  logger.info("webhook payload", data);

  const { webhookEventId } = data;
  const webhookEvent = await PaystackWebhookEventEntity.findOne({
    where: { id: webhookEventId },
  });
  if (!webhookEvent) {
    logger.error("webhook event not found for job", { webhookEventId });
    return;
  }

  const payload = webhookEvent.payload as unknown as PaystackWebhookEvent;
  const eventType = (payload?.event ?? "").split(".")[0];
  switch (eventType) {
    // charge: paystack has collected money
    case "charge":
      await processChargeEvent(payload as PaystackChargeWebhookEvent);
      break;

    // transfer: paystack is sending money out
    case "transfer":
      await processTransferEvent(payload as PaystackTransferWebhookEvent);
      break;

    default:
      break;
  }

  await PaystackWebhookEventEntity.markProcessed(webhookEvent.id);
}
