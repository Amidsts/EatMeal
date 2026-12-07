import { PayoutEvent } from "models/payout/payout.types";
import { PaystackTransferWebhookEvent } from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { applyPayoutEvent } from "./applyPayoutEvent";

const logger = createLogger(ModuleType.Controller, "TRANSFER_WEBHOOK");

const transferWebhookEvent: Record<
  PaystackTransferWebhookEvent["event"],
  PayoutEvent
> = {
  "transfer.success": PayoutEvent.SUCCESS,
  "transfer.failed": PayoutEvent.FAILED,
  "transfer.reversed": PayoutEvent.REVERSED,
};

/** transfer.* webhooks route through the same applyPayoutEvent as the API and sweeper. */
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

  await applyPayoutEvent(reference, event, {
    transferCode: payload.data?.transfer_code,
    // data.reason is the transfer narration we sent; the outcome is in
    // gateway_response
    reason: payload.data?.gateway_response ?? undefined,
  });
}
