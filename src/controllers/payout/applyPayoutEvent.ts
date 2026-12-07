import { Payouts } from "models/payout/payout.entity";
import { PayoutEvent, PayoutStatus } from "models/payout/payout.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { OutboxEntity } from "models/outbox/outbox.entity";
import { OutboxEventType } from "models/outbox/outbox.types";
import { ActivityEntity } from "models/activity/activity.entity";
import createLogger, { ModuleType } from "utils/logger";
import { nextStatus } from "./transitions";

const logger = createLogger(ModuleType.Controller, "PAYOUT");

export const WALLET_FUNDING_REFUND_KIND = "wallet_funding_refund";

export type PayoutEventDetail = {
  transferCode?: string;
  reason?: string;
};

/**
 * Single entry point for every payout state change: inline API
 * outcomes, transfer.* webhooks and the sweeper. Replays and out-of-order
 * events are no-ops (nextStatus returns null). Ledger entries are posted
 * before the status update (sequential); the conditional status update makes
 * concurrent callers safe, and the undo post is idempotent.
 */
export async function applyPayoutEvent(
  reference: string,
  event: PayoutEvent,
  detail: PayoutEventDetail = {},
): Promise<{
  applied: boolean;
  from: PayoutStatus;
  to?: PayoutStatus;
}> {
  const payout = await Payouts.getPayout({ reference });
  if (!payout) {
    // a transfer we didn't make — alert
    logger.error("critical: event for unknown payout", {
      reference,
      event,
    });
    throw new Error(`unknown payout ${reference}`);
  }

  const from = payout.status;
  const to = nextStatus(from, event);
  if (!to) {
    logger.info("payout event ignored (replay or out-of-order)", {
      reference,
      from,
      event,
    });
    return { applied: false, from };
  }

  if (to === PayoutStatus.FAILED) {
    const failed = await Payouts.transition(payout.id, from, {
      status: PayoutStatus.FAILED,
      failureReason: detail.reason ?? payout.failureReason,
    });
    if (!failed) return { applied: false, from };
    await recordPayoutActivity(payout.id, to, from, detail);

    // separate step on purpose: a crash here leaves FAILED for the sweeper
    return applyPayoutEvent(
      reference,
      PayoutEvent.ENTRY_POSTED,
      detail,
    );
  }

  if (to === PayoutStatus.REVERSED) {
    await undoHold(payout);
  }

  const applied = await Payouts.transition(payout.id, from, {
    status: to,
    providerTransferCode:
      detail.transferCode ?? payout.providerTransferCode,
    failureReason: detail.reason ?? payout.failureReason,
  });
  if (!applied) {
    logger.info("payout moved by another writer", {
      reference,
      from,
      to,
    });
    return { applied: false, from };
  }

  // SETTLED -> REVERSED is the alarming case: a settled transfer bounced.
  if (to === PayoutStatus.REVERSED && from === PayoutStatus.SETTLED) {
    logger.error("critical: settled transfer reversed", {
      reference,
      payoutId: payout.id,
    });
    // TODO: no consumer for OPS_ALERT_TRANSFER_REVERSED yet; saved for ops
    // visibility (default PUBLISHED so the delivery relay doesn't loop on it).
    await OutboxEntity.save({
      eventType: OutboxEventType.OPS_ALERT_TRANSFER_REVERSED,
      payload: { reference, payoutId: payout.id },
    });
  }

  await recordPayoutActivity(payout.id, to, from, detail);
  return { applied: true, from, to };
}

/**
 * Dr base_ngn · Cr payee, returning the held amount. Only posts if the hold
 * was actually posted (a crash between row insert and hold leaves none), and
 * never for a wallet-funding refund, which never held anything.
 */
async function undoHold(payout: Payouts): Promise<void> {
  if (payout.metadata?.kind === WALLET_FUNDING_REFUND_KIND) return;

  const held = await LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.PAYOUT,
    referenceId: payout.id,
    userId: payout.userId,
  });
  if (!held) {
    logger.info("no hold posted for payout, nothing to undo", {
      payoutId: payout.id,
    });
    return;
  }

  const undone = await LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.PAYOUT,
    referenceId: payout.id,
    userId: payout.userId,
  });
  if (undone) return;

  await LedgerEntriesEntity.writeDoubleLedgerEntries({
    referenceType: ReferenceType.PAYOUT,
    referenceId: payout.id,
    senderId: getBaseUserId(payout.currency),
    recipientId: payout.userId,
    currency: payout.currency,
    amount: payout.amount,
  });
}

async function recordPayoutActivity(
  payoutId: string,
  status: PayoutStatus,
  fromStatus: PayoutStatus,
  detail: PayoutEventDetail,
): Promise<void> {
  ActivityEntity.recordActivity({
    referenceType: ReferenceType.PAYOUT,
    referenceId: payoutId,
    status,
    metadata: { fromStatus, ...detail },
  }).catch((e) => {
    logger.error(e.message);
  });
}
