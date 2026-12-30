import {
  failWalletFunding,
  processWalletFunding,
} from "controllers/walletFunding";
import createLogger, { ModuleType } from "utils/logger";
import { PaystackChargeWebhookEvent } from "./types_paystack";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

export async function processChargeEvent(
  payload: PaystackChargeWebhookEvent,
): Promise<void> {
  const reference = payload.data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", {
      data: payload.data,
    });
    return;
  }

  switch (payload.event) {
    case "charge.success":
      await processWalletFunding(reference);
      break;

    case "charge.failed":
      await failWalletFunding(reference);
      break;

    default:
      logger.info("ignoring non-charge paystack event", {
        event: payload.event,
      });
      break;
  }
}
