import { OrderEntity } from "models/orders/order.entity";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { ActivityEntity } from "models/activity/activity.entity";
import createLogger, { ModuleType } from "utils/logger";
import { compareMoney } from "utils/money";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Controller, "ORDER_PENDING_FUND");

// export async function createOrderPendingFund(
//   order: OrderEntity,
// ): Promise<PendingFundEntity> {
//   const pendingFund = await PendingFundEntity.insertData({
//     amount: order.total,
//     currency: order.currency,
//     referenceType: PendingFundReferenceType.ORDER,
//     referenceId: order.id,
//     status: PendingFundStatus.PENDING,
//   });

//   const ledgerEntriesExists = await hasLedgerEnteries(order, pendingFund);
//   if (!ledgerEntriesExists) {
//     await LedgerEntriesEntity.writeDoubleLedgerEntries({
//       referenceType: ReferenceType.PENDING_FUND,
//       referenceId: pendingFund.id,
//       senderId: order.customerId,
//       recipientId: getBaseUserId(currency),
//       currency: order.currency,
//       amount: order.total,
//     });
//     ActivityEntity.recordActivity({
//       referenceType: ReferenceType.PENDING_FUND,
//       referenceId: pendingFund.id,
//       status: PendingFundStatus.PENDING,
//       metadata: { orderId: order.id },
//     }).catch((e) => {
//       logger.error(e.message);
//     });
//   }

//   return pendingFund;
// }

export async function hasLedgerEnteries(
  order: OrderEntity,
  pendingFund: PendingFundEntity,
): Promise<boolean> {
  return LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
    userId: order.customerId,
  });
}

export async function getOrderPendingFund(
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
export async function resolveOrderPendingFundToPayees(
  order: OrderEntity,
  riderId: string,
): Promise<void> {
  const pendingFund = await getOrderPendingFund(order.id);
  if (!pendingFund || pendingFund.status !== PendingFundStatus.PENDING) {
    logger.info("order pending fund not pending, nothing to resolve", {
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
    await payFromBase({
      recipientId: split.userId,
      amount: split.amount,
      currency: order.currency,
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
    });
  }

  const resolved = await PendingFundEntity.transition(
    pendingFund.id,
    PendingFundStatus.PENDING,
    PendingFundStatus.RESOLVED,
    { splits, serviceFee: order.serviceFee },
  );
  if (resolved) {
    ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.RESOLVED,
      metadata: { fromStatus: PendingFundStatus.PENDING, orderId: order.id },
    }).catch((e) => {
      logger.error(e.message);
    });
  }
}

export async function refundOrderPendingFund(
  order: OrderEntity,
): Promise<void> {
  const pendingFund = await getOrderPendingFund(order.id);
  if (!pendingFund || pendingFund.status !== PendingFundStatus.PENDING) {
    logger.info("order pending fund not pending, nothing to refund", {
      orderId: order.id,
      status: pendingFund?.status,
    });
    return;
  }

  await payFromBase({
    recipientId: order.customerId,
    amount: pendingFund.amount,
    currency: order.currency,
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
  });

  await PendingFundEntity.transition(
    pendingFund.id,
    PendingFundStatus.PENDING,
    PendingFundStatus.REVERSED,
  );
}

export async function payFromBase({
  recipientId,
  amount,
  currency,
  referenceType,
  referenceId,
}: {
  recipientId: string;
  amount: string;
  currency: Currency;
  referenceType: ReferenceType;
  referenceId: string;
}): Promise<void> {
  const paid = await LedgerEntriesEntity.hasEntries({
    referenceType,
    referenceId,
    userId: recipientId,
  });
  if (paid) return;

  await LedgerEntriesEntity.writeDoubleLedgerEntries({
    referenceType,
    referenceId,
    senderId: getBaseUserId(currency),
    recipientId,
    currency,
    amount,
  });
}
