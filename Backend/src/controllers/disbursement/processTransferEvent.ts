import { DisbursementEvent } from "models/disbursement/disbursement.types";
import { PaystackTransferWebhookEvent } from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { applyDisbursementEvent } from "./applyDisbursementEvent";

const logger = createLogger(ModuleType.Controller, "TRANSFER_WEBHOOK");

const transferWebhookEvent: Record<
  PaystackTransferWebhookEvent["event"],
  DisbursementEvent
> = {
  "transfer.success": DisbursementEvent.SUCCESS,
  "transfer.failed": DisbursementEvent.FAILED,
  "transfer.reversed": DisbursementEvent.REVERSED,
};

/** transfer.* webhooks route through the same applyDisbursementEvent as the API and sweeper. */
export async function processTransferEvent(
  payload: PaystackTransferWebhookEvent,
): Promise<void> {
  const event = transferWebhookEvent[payload.event];
  const reference = payload.data?.reference;
  if (!event || !reference) {
    logger.info("ignoring transfer webhook event", {
      event: payload.event,
      reference,
    });
    return;
  }

  await applyDisbursementEvent(reference, event, {
    transferCode: payload.data?.transfer_code,
    // data.reason is the transfer narration we sent; the outcome is in
    // gateway_response
    reason: payload.data?.gateway_response ?? undefined,
  });
}
