import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { DisbursementEntity } from "models/disbursement/disbursement.entity";
import {
  DisbursementEvent,
  DisbursementStatus,
} from "models/disbursement/disbursement.types";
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
  applyDisbursementEvent,
  DisbursementEventDetail,
} from "./applyDisbursementEvent";

const logger = createLogger(ModuleType.Controller, "WITHDRAWAL");

const DEFAULT_WITHDRAWAL_MIN_AMOUNT = 100;
const NGN = "NGN";

/**
 * Rider withdrawal: insert the PENDING disbursement (idempotent on the
 * client's Idempotency-Key), post the hold (Dr rider · Cr base_ngn), then
 * call Paystack inline — never inside the holding transaction.
 */
export async function requestWithdrawal({
  userId,
  amount,
  idempotencyKey,
}: {
  userId: string;
  amount: string;
  idempotencyKey: string;
}): Promise<DisbursementEntity> {
  const withdrawalAmount = toMoney(amount);
  const minAmount = await getNumberConfig(
    ConfigKeys.WITHDRAWAL_MIN_AMOUNT,
    DEFAULT_WITHDRAWAL_MIN_AMOUNT,
  );
  if (compareMoney(withdrawalAmount, minAmount) < 0) {
    throw new RouteError(errors.WITHDRAWAL_BELOW_MINIMUM(minAmount), 400);
  }

  const reference = `payout_${idempotencyKey}`;

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `withdraw:${userId}`,
  );
  if (lockExists) {
    throw new RouteError(errors.WITHDRAWAL_IN_PROGRESS, 400);
  }

  let disbursement: DisbursementEntity;
  try {
    const existing = await DisbursementEntity.getDisbursement({ reference });
    if (existing) {
      if (existing.userId !== userId) {
        throw new RouteError(errors.IDEMPOTENCY_KEY_REUSED, 409);
      }
      logger.info("duplicate withdrawal request, returning existing", {
        userId,
        reference,
      });
      return existing;
    }

    await checkDailyLimit(userId, withdrawalAmount);

    const recipientCode = await getPayoutRecipientCode(userId);
    if (!recipientCode) {
      throw new RouteError(errors.PAYOUT_ACCOUNT_MISSING, 400);
    }

    ({ disbursement } = await DisbursementEntity.insertData({
      reference,
      userId,
      amount: withdrawalAmount,
      currency: NGN,
      recipientCode,
      status: DisbursementStatus.PENDING,
    }));
    ActivityEntity.recordActivity({
      referenceType: ReferenceType.DISBURSEMENT,
      referenceId: disbursement.id,
      status: DisbursementStatus.PENDING,
    }).catch((e) => {
      logger.error(e.message);
    });

    try {
      await LedgerEntriesEntity.writeDoubleLedgerEntries({
        referenceType: ReferenceType.DISBURSEMENT,
        referenceId: disbursement.id,
        senderId: userId,
        recipientId: getBaseUserId(NGN),
        currency: NGN,
        amount: withdrawalAmount,
      });
    } catch (error: any) {
      // no hold, no transfer: close the row so it doesn't sit PENDING
      await DisbursementEntity.transition(
        disbursement.id,
        DisbursementStatus.PENDING,
        {
          status: DisbursementStatus.REVERSED,
          failureReason: error?.message,
        },
      );
      throw error;
    }
  } finally {
    await releaseRedlock(acquiredRedlock);
  }

  await submitDisbursement(disbursement);
  return (await DisbursementEntity.getDisbursement({ id: disbursement.id }))!;
}

/**
 * Calls Paystack and routes the outcome through applyDisbursementEvent.
 * 2xx -> api_accepted; 4xx -> api_rejected (certain, nothing was created);
 * timeout / network / 5xx -> api_unknown (Paystack MAY have created it).
 */
export async function submitDisbursement(
  disbursement: DisbursementEntity,
): Promise<void> {
  const { event, detail } = await callPaystackTransfer(disbursement);
  logger.info("paystack transfer outcome", {
    reference: disbursement.reference,
    event,
    ...detail,
  });
  await applyDisbursementEvent(disbursement.reference, event, detail);
}

async function callPaystackTransfer(
  disbursement: DisbursementEntity,
): Promise<{ event: DisbursementEvent; detail: DisbursementEventDetail }> {
  try {
    const body = await initiatePaystackTransfer({
      amountKobo: Math.round(Number(disbursement.amount) * 100),
      recipientCode: disbursement.recipientCode!,
      reference: disbursement.reference,
    });
    if (body?.status) {
      return {
        event: DisbursementEvent.API_ACCEPTED,
        detail: { transferCode: body?.data?.transfer_code },
      };
    }
    return {
      event: DisbursementEvent.API_REJECTED,
      detail: { reason: body?.message ?? "rejected" },
    };
  } catch (error: any) {
    const httpStatus = error?.response?.status;
    if (httpStatus >= 400 && httpStatus < 500) {
      return {
        event: DisbursementEvent.API_REJECTED,
        detail: { reason: error?.response?.data?.message ?? `http ${httpStatus}` },
      };
    }
    return {
      event: DisbursementEvent.API_UNKNOWN,
      detail: { reason: error?.message ?? "network" },
    };
  }
}

async function checkDailyLimit(userId: string, amount: string): Promise<void> {
  const dailyLimit = await getNumberConfig(ConfigKeys.WITHDRAWAL_DAILY_LIMIT, 0);
  if (dailyLimit <= 0) return;

  const withdrawnToday = await DisbursementEntity.getDailyTotal(userId);
  if (compareMoney(addMoney(withdrawnToday, amount), dailyLimit) > 0) {
    throw new RouteError(errors.WITHDRAWAL_DAILY_LIMIT_EXCEEDED, 400);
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
