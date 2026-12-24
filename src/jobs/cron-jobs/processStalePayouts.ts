import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { verifyPaystackTransfer } from "controllers/paystack/client";
import {
  PaystackTransfer,
  PaystackTransferStatus,
} from "controllers/paystack/types_paystack";
import { failPayout, settlePayout } from "controllers/payout";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PROCESS_STALE_PAYOUTS");

const STUCK_PAYOUT_MINUTES = 10;

const FAILED_TRANSFER_STATUSES: PaystackTransferStatus[] = [
  "failed",
  "abandoned",
  "blocked",
  "rejected",
];

export async function processStalePayouts(): Promise<void> {
  const stuck = await Payouts.getStuck(STUCK_PAYOUT_MINUTES);
  if (!stuck.length) return;

  logger.info("processing stale payouts", { count: stuck.length });

  for (const payout of stuck) {
    try {
      await recoverPayout(payout);
    } catch (error: any) {
      logger.error("failed to recover stuck payout", {
        reference: payout.id,
        error: error?.message,
      });
    }
  }
}

async function recoverPayout(payout: Payouts): Promise<void> {
  const reference = payout.id;

  const transfer = await findPaystackTransfer(reference);
  if (!transfer) {
    await failPayout(reference, { reason: "transfer not found at paystack" });
    return;
  }

  await Payouts.update(
    { id: payout.id, status: PayoutStatus.PROCESSING },
    {
      status: PayoutStatus.SENT_FOR_PAYOUT,
      providerTransferId: transfer.transfer_code,
    },
  );

  if (transfer.status === "success") {
    await settlePayout(reference, transfer);
  } else if (FAILED_TRANSFER_STATUSES.includes(transfer.status)) {
    await failPayout(reference, {
      reason: transfer.gateway_response ?? transfer.status,
      transfer,
    });
  } else {
    logger.info("transfer still in flight at paystack", {
      reference,
      paystackStatus: transfer.status,
    });
  }
}

async function findPaystackTransfer(
  reference: string,
): Promise<PaystackTransfer | null> {
  try {
    return await verifyPaystackTransfer(reference);
  } catch (error: any) {
    if (error?.response?.status === 404) return null;
    throw error;
  }
}
