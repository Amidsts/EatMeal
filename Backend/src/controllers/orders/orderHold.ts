import { OrderEntity } from "models/orders/order.entity";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { BASE_NGN_USER_ID, ReferenceType } from "models/ledgerEntries/type";
import { ActivityEntity } from "models/activity/activity.entity";
import createLogger, { ModuleType } from "utils/logger";
import { compareMoney } from "utils/money";

const logger = createLogger(ModuleType.Controller, "ORDER_HOLD");

/**
 * Escrow for an order: pending_funds row (idempotent per order), then
 * Dr customer · Cr base_ngn for the order total.
 */
export async function createOrderHold(
  order: OrderEntity,
): Promise<PendingFundEntity> {
  const pendingFund = await PendingFundEntity.insertData({
    amount: order.total,
    currency: order.currency,
    referenceType: PendingFundReferenceType.ORDER,
    referenceId: order.id,
    status: PendingFundStatus.PENDING,
  });

  const held = await isHoldPosted(order, pendingFund);
  if (!held) {
    await LedgerEntriesEntity.writeDoubleLedgerEntries({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      senderId: order.customerId,
      recipientId: BASE_NGN_USER_ID,
      currency: order.currency,
      amount: order.total,
    });
    await ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.PENDING,
      metadata: { orderId: order.id },
    });
  }

  return pendingFund;
}

export async function isHoldPosted(
  order: OrderEntity,
  pendingFund: PendingFundEntity,
): Promise<boolean> {
  return LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
    userId: order.customerId,
    direction: "debit",
  });
}

export async function getOrderHold(
  orderId: string,
): Promise<PendingFundEntity | null> {
  return PendingFundEntity.getPendingFund({
    referenceType: PendingFundReferenceType.ORDER,
    referenceId: orderId,
  });
}

/**
 * Delivery settlement: one entry pair per payee (Dr base_ngn · Cr payee).
 * The service fee needs no entry — it was credited to base_ngn at payment
 * and simply stays there as revenue. Safe to re-run: each pair is
 * pre-checked and the pending_fund transition is conditional.
 */
export async function resolveOrderHoldToPayees(
  order: OrderEntity,
  riderId: string,
): Promise<void> {
  const pendingFund = await getOrderHold(order.id);
  if (!pendingFund || pendingFund.status !== PendingFundStatus.PENDING) {
    logger.info("order hold not pending, nothing to resolve", {
      orderId: order.id,
      status: pendingFund?.status,
    });
    return;
  }

  const splits = [
    { userId: order.cookId, amount: order.subTotal },
    { userId: riderId, amount: order.deliveryFee },
  ].filter((split) => compareMoney(split.amount, "0") > 0);

  for (const split of splits) {
    await payFromHold(pendingFund, order.currency, split);
  }

  const resolved = await PendingFundEntity.transition(
    pendingFund.id,
    PendingFundStatus.PENDING,
    PendingFundStatus.RESOLVED,
    { splits, serviceFee: order.serviceFee },
  );
  if (resolved) {
    await ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.RESOLVED,
      metadata: { fromStatus: PendingFundStatus.PENDING, orderId: order.id },
    });
  }
}

/** Cancellation: full refund of the hold to the customer, pending_fund voided. */
export async function refundOrderHold(order: OrderEntity): Promise<void> {
  const pendingFund = await getOrderHold(order.id);
  if (!pendingFund || pendingFund.status !== PendingFundStatus.PENDING) {
    logger.info("order hold not pending, nothing to refund", {
      orderId: order.id,
      status: pendingFund?.status,
    });
    return;
  }

  await payFromHold(pendingFund, order.currency, {
    userId: order.customerId,
    amount: pendingFund.amount,
  });

  const voided = await PendingFundEntity.transition(
    pendingFund.id,
    PendingFundStatus.PENDING,
    PendingFundStatus.VOIDED,
  );
  if (voided) {
    await ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.VOIDED,
      metadata: { fromStatus: PendingFundStatus.PENDING, orderId: order.id },
    });
  }
}

async function payFromHold(
  pendingFund: PendingFundEntity,
  currency: string,
  { userId, amount }: { userId: string; amount: string },
): Promise<void> {
  const paid = await LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
    userId,
    direction: "credit",
  });
  if (paid) return;

  await LedgerEntriesEntity.writeDoubleLedgerEntries({
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
    senderId: BASE_NGN_USER_ID,
    recipientId: userId,
    currency,
    amount,
  });
}
