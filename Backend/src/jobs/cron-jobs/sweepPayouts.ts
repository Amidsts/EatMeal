import { Payouts } from "models/payout/payout.entity";
import { PayoutEvent, PayoutStatus } from "models/payout/payout.types";
import { verifyPaystackTransfer } from "controllers/paystack/client";
import {
  PaystackTransfer,
  PaystackTransferStatus,
} from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { applyPayoutEvent } from "controllers/payout/applyPayoutEvent";

const logger = createLogger(ModuleType.Job, "SWEEP_PAYOUTS");

const STUCK_PAYOUT_MINUTES = 10;

/** Paystack transfer status -> our event. Unlisted statuses are still in flight. */
const paystackTransferEvent: Partial<
  Record<PaystackTransferStatus, PayoutEvent>
> = {
  success: PayoutEvent.SUCCESS,
  failed: PayoutEvent.FAILED,
  abandoned: PayoutEvent.FAILED,
  blocked: PayoutEvent.FAILED,
  rejected: PayoutEvent.FAILED,
  reversed: PayoutEvent.REVERSED,
};

/**
 * Verify-by-reference sweeper for payouts stuck in PENDING,
 * SENT_FOR_PAYOUT or FAILED. Every change goes through applyPayoutEvent.
 */
export async function sweepPayouts(): Promise<void> {
  const stuck = await Payouts.getStuck(STUCK_PAYOUT_MINUTES);
  if (!stuck.length) return;

  logger.info("sweeping stuck payouts", { count: stuck.length });

  for (const payout of stuck) {
    try {
      await recoverPayout(payout);
    } catch (error: any) {
      logger.error("failed to recover stuck payout", {
        reference: payout.reference,
        error: error?.message,
      });
    }
  }
}

async function recoverPayout(payout: Payouts): Promise<void> {
  const { reference, status } = payout;

  // FAILED recorded but the undo-hold follow-up never ran
  if (status === PayoutStatus.FAILED) {
    await applyPayoutEvent(reference, PayoutEvent.ENTRY_POSTED);
    return;
  }

  const transfer = await findPaystackTransfer(reference);

  if (!transfer) {
    // never reached Paystack: PENDING -> REVERSED (api_rejected);
    // SENT_FOR_PAYOUT -> FAILED -> REVERSED
    const event =
      status === PayoutStatus.PENDING
        ? PayoutEvent.API_REJECTED
        : PayoutEvent.FAILED;
    await applyPayoutEvent(reference, event, {
      reason: "transfer not found at paystack",
    });
    return;
  }

  const detail = { transferCode: transfer.transfer_code };
  if (status === PayoutStatus.PENDING) {
    // Paystack has it: move to SENT_FOR_PAYOUT first, then apply its outcome
    await applyPayoutEvent(
      reference,
      PayoutEvent.API_ACCEPTED,
      detail,
    );
  }

  const event = paystackTransferEvent[transfer.status];
  if (!event) {
    logger.info("transfer still in flight at paystack", {
      reference,
      paystackStatus: transfer.status,
    });
    return;
  }
  await applyPayoutEvent(reference, event, detail);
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
