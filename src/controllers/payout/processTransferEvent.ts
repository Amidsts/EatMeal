import { verifyPaystackTransfer } from "controllers/paystack/client";
import {
  PaystackTransferStatus,
  PaystackTransferWebhookEvent,
} from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { failPayout, settlePayout } from "./index";

const logger = createLogger(ModuleType.Controller, "TRANSFER_WEBHOOK");

const webhookTransferStatus: Record<
  PaystackTransferWebhookEvent["event"],
  PaystackTransferStatus
> = {
  "transfer.success": "success",
  "transfer.failed": "failed",
};

export async function processTransferEvent(
  payload: PaystackTransferWebhookEvent,
): Promise<void> {
  const { event, data } = payload;
  const eventStatus = webhookTransferStatus[event];
  const reference = data?.reference;
  if (!eventStatus || !reference) {
    logger.info("ignoring transfer webhook event", { event, reference });
    return;
  }

  //NOTE: check if reference could have text prefix, if so, remove before sending to paystack
  const { status: providerStatus } = await verifyPaystackTransfer(reference);
  if (providerStatus !== eventStatus) {
    logger.info("transfer webhook does not match paystack status, ignoring", {
      event,
      reference,
      providerStatus,
    });
    return;
  }

  switch (event) {
    case "transfer.success":
      await settlePayout(reference, data);
      break;
    case "transfer.failed":
      await failPayout(reference, {
        reason: data.gateway_response ?? "failed",
        transfer: data,
      });
      break;
  }
}
