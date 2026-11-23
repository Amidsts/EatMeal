import { DisbursementEntity } from "models/disbursement/disbursement.entity";
import {
  DisbursementEvent,
  DisbursementStatus,
} from "models/disbursement/disbursement.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { OutboxEntity } from "models/outbox/outbox.entity";
import { OutboxEventType } from "models/outbox/outbox.types";
import { ActivityEntity } from "models/activity/activity.entity";
import createLogger, { ModuleType } from "utils/logger";
import { nextStatus } from "./transitions";

const logger = createLogger(ModuleType.Controller, "DISBURSEMENT");

export const WALLET_FUNDING_REFUND_KIND = "wallet_funding_refund";

export type DisbursementEventDetail = {
  transferCode?: string;
  reason?: string;
};

/**
 * Single entry point for every disbursement state change: inline API
 * outcomes, transfer.* webhooks and the sweeper. Replays and out-of-order
 * events are no-ops (nextStatus returns null). Ledger entries are posted
 * before the status update (sequential); the conditional status update makes
 * concurrent callers safe, and the undo post is idempotent.
 */
export async function applyDisbursementEvent(
  reference: string,
  event: DisbursementEvent,
  detail: DisbursementEventDetail = {},
): Promise<{
  applied: boolean;
  from: DisbursementStatus;
  to?: DisbursementStatus;
}> {
  const disbursement = await DisbursementEntity.getDisbursement({ reference });
  if (!disbursement) {
    // a transfer we didn't make — alert
    logger.error("critical: event for unknown disbursement", {
      reference,
      event,
    });
    throw new Error(`unknown disbursement ${reference}`);
  }

  const from = disbursement.status;
  const to = nextStatus(from, event);
  if (!to) {
    logger.info("disbursement event ignored (replay or out-of-order)", {
      reference,
      from,
      event,
    });
    return { applied: false, from };
  }

  if (to === DisbursementStatus.FAILED) {
    const failed = await DisbursementEntity.transition(disbursement.id, from, {
      status: DisbursementStatus.FAILED,
      failureReason: detail.reason ?? disbursement.failureReason,
    });
    if (!failed) return { applied: false, from };
    await recordDisbursementActivity(disbursement.id, to, from, detail);

    // separate step on purpose: a crash here leaves FAILED for the sweeper
    return applyDisbursementEvent(
      reference,
      DisbursementEvent.ENTRY_POSTED,
      detail,
    );
  }

  if (to === DisbursementStatus.REVERSED) {
    await undoHold(disbursement);
  }

  const applied = await DisbursementEntity.transition(disbursement.id, from, {
    status: to,
    providerTransferCode:
      detail.transferCode ?? disbursement.providerTransferCode,
    failureReason: detail.reason ?? disbursement.failureReason,
  });
  if (!applied) {
    logger.info("disbursement moved by another writer", { reference, from, to });
    return { applied: false, from };
  }

  // SETTLED -> REVERSED is the alarming case: a settled transfer bounced.
  if (to === DisbursementStatus.REVERSED && from === DisbursementStatus.SETTLED) {
    logger.error("critical: settled transfer reversed", {
      reference,
      disbursementId: disbursement.id,
    });
    // TODO: no consumer for OPS_ALERT_TRANSFER_REVERSED yet; saved for ops
    // visibility (default PUBLISHED so the delivery relay doesn't loop on it).
    await OutboxEntity.save({
      eventType: OutboxEventType.OPS_ALERT_TRANSFER_REVERSED,
      payload: { reference, disbursementId: disbursement.id },
    });
  }

  await recordDisbursementActivity(disbursement.id, to, from, detail);
  return { applied: true, from, to };
}

/**
 * Dr base_ngn · Cr payee, returning the held amount. Only posts if the hold
 * was actually posted (a crash between row insert and hold leaves none), and
 * never for a wallet-funding refund, which never held anything.
 */
async function undoHold(disbursement: DisbursementEntity): Promise<void> {
  if (disbursement.metadata?.kind === WALLET_FUNDING_REFUND_KIND) return;

  const held = await LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.DISBURSEMENT,
    referenceId: disbursement.id,
    userId: disbursement.userId,
    direction: "debit",
  });
  if (!held) {
    logger.info("no hold posted for disbursement, nothing to undo", {
      disbursementId: disbursement.id,
    });
    return;
  }

  const undone = await LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.DISBURSEMENT,
    referenceId: disbursement.id,
    userId: disbursement.userId,
    direction: "credit",
  });
  if (undone) return;

  await LedgerEntriesEntity.writeDoubleLedgerEntries({
    referenceType: ReferenceType.DISBURSEMENT,
    referenceId: disbursement.id,
    senderId: getBaseUserId(disbursement.currency),
    recipientId: disbursement.userId,
    currency: disbursement.currency,
    amount: disbursement.amount,
  });
}

async function recordDisbursementActivity(
  disbursementId: string,
  status: DisbursementStatus,
  fromStatus: DisbursementStatus,
  detail: DisbursementEventDetail,
): Promise<void> {
  ActivityEntity.recordActivity({
    referenceType: ReferenceType.DISBURSEMENT,
    referenceId: disbursementId,
    status,
    metadata: { fromStatus, ...detail },
  }).catch((e) => {
    logger.error(e.message);
  });
}
