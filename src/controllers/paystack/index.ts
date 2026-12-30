import crypto from "crypto";
import { PaystackWebhookEventEntity } from "models/paystackWebhookEvent/paystack_webhook_event.entity";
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

export async function queuePaystackWebhookEvent(
  payload: PaystackWebhookEvent & { data: { id: number } },
): Promise<void> {
  const webhookEvent = await PaystackWebhookEventEntity.insertData({
    // Paystack's data.id is numeric; paystack_webhook_events.event_id is varchar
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
    // charge: paystack collected money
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
