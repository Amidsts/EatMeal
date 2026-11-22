import { DisbursementEntity } from "models/disbursement/disbursement.entity";
import {
  DisbursementEvent,
  DisbursementStatus,
} from "models/disbursement/disbursement.types";
import { verifyPaystackTransfer } from "controllers/paystack/client";
import {
  PaystackTransfer,
  PaystackTransferStatus,
} from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { applyDisbursementEvent } from "controllers/disbursement/applyDisbursementEvent";

const logger = createLogger(ModuleType.Job, "SWEEP_DISBURSEMENTS");

const STUCK_DISBURSEMENT_MINUTES = 10;

/** Paystack transfer status -> our event. Unlisted statuses are still in flight. */
const paystackTransferEvent: Partial<
  Record<PaystackTransferStatus, DisbursementEvent>
> = {
  success: DisbursementEvent.SUCCESS,
  failed: DisbursementEvent.FAILED,
  abandoned: DisbursementEvent.FAILED,
  blocked: DisbursementEvent.FAILED,
  rejected: DisbursementEvent.FAILED,
  reversed: DisbursementEvent.REVERSED,
};

/**
 * Verify-by-reference sweeper for disbursements stuck in PENDING,
 * SENT_FOR_PAYOUT or FAILED. Every change goes through applyDisbursementEvent.
 */
export async function sweepDisbursements(): Promise<void> {
  const stuck = await DisbursementEntity.getStuck(STUCK_DISBURSEMENT_MINUTES);
  if (!stuck.length) return;

  logger.info("sweeping stuck disbursements", { count: stuck.length });

  for (const disbursement of stuck) {
    try {
      await recoverDisbursement(disbursement);
    } catch (error: any) {
      logger.error("failed to recover stuck disbursement", {
        reference: disbursement.reference,
        error: error?.message,
      });
    }
  }
}

async function recoverDisbursement(
  disbursement: DisbursementEntity,
): Promise<void> {
  const { reference, status } = disbursement;

  // FAILED recorded but the undo-hold follow-up never ran
  if (status === DisbursementStatus.FAILED) {
    await applyDisbursementEvent(reference, DisbursementEvent.ENTRY_POSTED);
    return;
  }

  const transfer = await findPaystackTransfer(reference);

  if (!transfer) {
    // never reached Paystack: PENDING -> REVERSED (api_rejected);
    // SENT_FOR_PAYOUT -> FAILED -> REVERSED
    const event =
      status === DisbursementStatus.PENDING
        ? DisbursementEvent.API_REJECTED
        : DisbursementEvent.FAILED;
    await applyDisbursementEvent(reference, event, {
      reason: "transfer not found at paystack",
    });
    return;
  }

  const detail = { transferCode: transfer.transfer_code };
  if (status === DisbursementStatus.PENDING) {
    // Paystack has it: move to SENT_FOR_PAYOUT first, then apply its outcome
    await applyDisbursementEvent(
      reference,
      DisbursementEvent.API_ACCEPTED,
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
  await applyDisbursementEvent(reference, event, detail);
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
