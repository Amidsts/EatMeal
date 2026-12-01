import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { Payouts } from "models/payout/payout.entity";
import { PayoutEvent, PayoutStatus } from "models/payout/payout.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { ActivityEntity } from "models/activity/activity.entity";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { initiatePaystackTransfer } from "controllers/paystack/client";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import createLogger, { ModuleType } from "utils/logger";
import { addMoney, compareMoney, toMoney } from "utils/money";
import { errors } from "utils/errors";
import {
  applyPayoutEvent,
  PayoutEventDetail,
} from "./applyPayoutEvent";

const logger = createLogger(ModuleType.Controller, "PAYOUT");

const DEFAULT_PAYOUT_MIN_AMOUNT = 100;
const NGN = "NGN";

export async function requestPayout({
  userId,
  amount,
  idempotencyKey,
}: {
  userId: string;
  amount: string;
  idempotencyKey: string;
}): Promise<Payouts> {
  const payoutAmount = toMoney(amount);
  const minAmount = await getNumberConfig(
    ConfigKeys.PAYOUT_MIN_AMOUNT,
    DEFAULT_PAYOUT_MIN_AMOUNT,
  );
  if (compareMoney(payoutAmount, minAmount) < 0) {
    throw new RouteError({ message: errors.PAYOUT_BELOW_MINIMUM(minAmount) }, 400);
  }

  const reference = `payout_${idempotencyKey}`;

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `payout:${userId}`,
  );
  if (lockExists) {
    throw new RouteError({ message: errors.PAYOUT_IN_PROGRESS }, 400);
  }

  let payout: Payouts;
  try {
    const existing = await Payouts.getPayout({ reference });
    if (existing) {
      if (existing.userId !== userId) {
        throw new RouteError({ message: errors.IDEMPOTENCY_KEY_REUSED }, 409);
      }
      logger.info("duplicate payout request, returning existing", {
        userId,
        reference,
      });
      return existing;
    }

    await checkDailyLimit(userId, payoutAmount);

    const recipientCode = await getPayoutRecipientCode(userId);
    if (!recipientCode) {
      throw new RouteError({ message: errors.PAYOUT_ACCOUNT_MISSING }, 400);
    }

    ({ payout } = await Payouts.insertData({
      reference,
      userId,
      amount: payoutAmount,
      currency: NGN,
      recipientCode,
      status: PayoutStatus.PENDING,
    }));
    ActivityEntity.recordActivity({
      referenceType: ReferenceType.PAYOUT,
      referenceId: payout.id,
      status: PayoutStatus.PENDING,
    }).catch((e) => {
      logger.error(e.message);
    });

    try {
      await LedgerEntriesEntity.writeDoubleLedgerEntries({
        referenceType: ReferenceType.PAYOUT,
        referenceId: payout.id,
        senderId: userId,
        recipientId: getBaseUserId(NGN),
        currency: NGN,
        amount: payoutAmount,
      });
    } catch (error: any) {
      // no hold, no transfer: close the row so it doesn't sit PENDING
      await Payouts.transition(payout.id, PayoutStatus.PENDING, {
        status: PayoutStatus.REVERSED,
        failureReason: error?.message,
      });
      throw error;
    }
  } finally {
    await releaseRedlock(acquiredRedlock);
  }

  await submitPayout(payout);
  return (await Payouts.getPayout({ id: payout.id }))!;
}

/**
 * Calls Paystack and routes the outcome through applyPayoutEvent.
 */
export async function submitPayout(payout: Payouts): Promise<void> {
  const { event, detail } = await callPaystackTransfer(payout);
  logger.info("paystack transfer outcome", {
    reference: payout.reference,
    event,
    ...detail,
  });
  await applyPayoutEvent(payout.reference, event, detail);
}

async function callPaystackTransfer(
  payout: Payouts,
): Promise<{ event: PayoutEvent; detail: PayoutEventDetail }> {
  try {
    const body = await initiatePaystackTransfer({
      amountKobo: Math.round(Number(payout.amount) * 100),
      recipientCode: payout.recipientCode!,
      reference: payout.reference,
    });
    if (body?.status) {
      return {
        event: PayoutEvent.API_ACCEPTED,
        detail: { transferCode: body?.data?.transfer_code },
      };
    }
    return {
      event: PayoutEvent.API_REJECTED,
      detail: { reason: body?.message ?? "rejected" },
    };
  } catch (error: any) {
    const httpStatus = error?.response?.status;
    if (httpStatus >= 400 && httpStatus < 500) {
      return {
        event: PayoutEvent.API_REJECTED,
        detail: {
          reason: error?.response?.data?.message ?? `http ${httpStatus}`,
        },
      };
    }
    return {
      event: PayoutEvent.API_UNKNOWN,
      detail: { reason: error?.message ?? "network" },
    };
  }
}

async function checkDailyLimit(userId: string, amount: string): Promise<void> {
  const dailyLimit = await getNumberConfig(ConfigKeys.PAYOUT_DAILY_LIMIT, 0);
  if (dailyLimit <= 0) return;

  const withdrawnToday = await Payouts.getDailyTotal(userId);
  if (compareMoney(addMoney(withdrawnToday, amount), dailyLimit) > 0) {
    throw new RouteError({ message: errors.PAYOUT_DAILY_LIMIT_EXCEEDED }, 400);
  }
}

async function getPayoutRecipientCode(userId: string): Promise<string | null> {
  const bankAccount = await BankAccountEntity.getActiveBankAccount(userId);
  if (!bankAccount) {
    logger.info("no payout recipient configured for user", { userId });
    return null;
  }
  return bankAccount.recipientCode;
}
