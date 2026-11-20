import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  PaymentMethod,
  WalletFundingStatus,
} from "models/walletFunding/wallet_funding.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { BASE_NGN_USER_ID, ReferenceType } from "models/ledgerEntries/type";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundParkReason,
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { ActivityEntity } from "models/activity/activity.entity";
import { channelPaymentMethod } from "controllers/paystack/client";
import { handlePaystackTransaction } from "controllers/paystack/handlePaystackTransaction";
import {
  PaystackChargeWebhookEvent,
  PaystackTransaction,
} from "./types_paystack";
import { getNumberFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import { Provider } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";
import { addMoney, compareMoney, koboToNaira } from "utils/money";
import { In } from "typeorm";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

const STUCK_FUNDING_MINUTES = 10;

export async function processChargeEvent(
  payload: PaystackChargeWebhookEvent,
): Promise<void> {
  switch (payload.event) {
    case "charge.success":
      await handleChargeSuccess(payload.data);
      break;

    case "charge.failed":
      await handleChargeFailed(payload.data);
      break;

    default:
      logger.info("ignoring non-charge paystack event", {
        event: payload.event,
      });
      break;
  }
}

/**
 * PENDING-row-first: record that Paystack told us about this charge before
 * verifying anything, then claim -> verify -> credit / park / fail.
 */
async function handleChargeSuccess(data: PaystackTransaction): Promise<void> {
  logger.info("processing succesful charge event", { ...data });
  const reference = data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", { data });
    return;
  }

  const walletFunding = await WalletFundingEntity.insertData({
    provider: Provider.PAYSTACK,
    providerReference: reference,
    paymentMethod:
      channelPaymentMethod[data.channel] ?? PaymentMethod.BANK_TRANSFER,
    amount: koboToNaira(data.amount),
    currency: data.currency as WalletFundingEntity["currency"],
  });

  if (
    ![WalletFundingStatus.PENDING, WalletFundingStatus.SUBMITTED].includes(
      walletFunding!.status,
    )
  ) {
    logger.info("wallet funding not PENDING, skipping", {
      reference,
      walletFundingId: walletFunding!.id,
      status: walletFunding!.status,
    });
    return;
  }

  await processWalletFunding(walletFunding!);
}

async function processWalletFunding(
  walletFunding: WalletFundingEntity,
): Promise<void> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `charge_success:${walletFunding.id}`,
  );
  if (lockExists) {
    throw new Error(
      `wallet funding is currently in process ${walletFunding.id}`,
    );
  }

  try {
    const reference = walletFunding.providerReference;
    const transaction =
      await handlePaystackTransaction.verifyTransaction(reference);

    // verified figures replace the provisional webhook ones
    const amount = koboToNaira(transaction.amount);
    const currency = transaction.currency;

    const bankAccount = await BankAccountEntity.getBankAccount({
      customerCode: transaction.customer?.customer_code,
      provider: Provider.PAYSTACK,
    });
    if (!bankAccount) {
      logger.error("no bank account matches customer_code, parking", {
        reference,
        customerCode: transaction.customer?.customer_code,
      });
      await parkWalletFunding(walletFunding, {
        amount,
        currency,
        transaction,
        reason: PendingFundParkReason.NO_MATCH,
      });
      return;
    }

    const claimed = await WalletFundingEntity.updateWalletFunding(
      {
        id: walletFunding.id,
        status: In([
          WalletFundingStatus.PENDING,
          WalletFundingStatus.SUBMITTED,
        ]),
      },
      { status: WalletFundingStatus.PROCESSING, userId: bankAccount.userId },
    );
    if (!claimed) {
      logger.info("wallet funding already claimed, skipping", {
        walletFundingId: walletFunding.id,
      });
      return;
    }

    try {
      await verifyAndSettle(walletFunding, transaction);
    } catch (error: any) {
      const isLedgerEnteriesPosted = await LedgerEntriesEntity.hasEntry({
        referenceType: ReferenceType.WALLET_FUNDING,
        referenceId: walletFunding.id,
        direction: "credit",
      });
      if (isLedgerEnteriesPosted) {
        // money moved but the SETTLED
        await WalletFundingEntity.updateWalletFunding(
          {
            id: walletFunding.id,
            status: WalletFundingStatus.PROCESSING,
          },
          {
            errorMessage: error?.message,
            status: WalletFundingStatus.POSTED,
          },
        );
        logger.error("wallet funding posted but not settled", {
          walletFundingId: walletFunding.id,
          error: error?.message,
        });
        return;
      }

      // left PROCESSING: the sweeper re-runs it after STUCK_FUNDING_MINUTES
      logger.error("wallet funding failed before posting", {
        walletFundingId: walletFunding.id,
        error: error?.message,
      });
      throw error;
    }
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function verifyAndSettle(
  walletFunding: WalletFundingEntity,
): Promise<void> {
  if (transaction?.status === "failed") {
    await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
      {
        providerMetadata: {
          ...walletFunding.providerMetadata,
          [WalletFundingStatus.FAILED]: transaction,
        },
        status: WalletFundingStatus.FAILED,
      },
    );
    await recordFundingActivity(walletFunding.id, WalletFundingStatus.FAILED, {
      reason: "verify returned failed",
    });
    return;
  }

  if (transaction?.status !== "success") {
    // not final at Paystack yet; release the claim for a later run
    logger.info("paystack transaction not successful yet", {
      reference,
      status: transaction?.status,
    });
    await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
      { status: WalletFundingStatus.PENDING },
    );
    return;
  }

  const maxBalance = await getNumberFlag(FlagKeys.WALLET_MAX_BALANCE, 0);
  if (maxBalance > 0) {
    const accountBalance = await AccountBalanceEntity.findOneBy({
      userId: walletFunding!.userId,
      currency,
    });
    const projected = addMoney(accountBalance?.balance ?? "0", amount);
    if (compareMoney(projected, maxBalance) > 0) {
      logger.info("wallet funding would breach max balance, parking", {
        reference,
        userId,
        maxBalance,
      });
      await parkWalletFunding(walletFunding, {
        amount,
        currency,
        transaction,
        userId,
        reason: PendingFundParkReason.MAX_BALANCE,
      });
      return;
    }
  }

  await creditWalletFunding({
    walletFunding,
    userId,
    amount,
    currency,
    from: WalletFundingStatus.PROCESSING,
    providerMetadata: transaction,
  });

  logger.info("wallet funded", { userId, reference, amount });
  // TODO: notify the customer (push/in-app) — no wallet-event notification path
  // exists yet, workers/notification.ts currently only handles newMeal alerts
}

/**
 * Posts Dr base_ngn · Cr user (pre-checked, idempotent), then stamps SETTLED.
 * Entries and the status update are sequential, not one transaction.
 */
export async function creditWalletFunding({
  walletFunding,
  userId,
  amount,
  currency,
  from,
  providerMetadata,
}: {
  walletFunding: WalletFundingEntity;
  userId: string;
  amount: string;
  currency: string;
  from: WalletFundingStatus;
  providerMetadata?: PaystackTransaction;
}): Promise<void> {
  const alreadyPosted = await LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    userId,
    direction: "credit",
  });
  if (!alreadyPosted) {
    // Fee absorbed by EatMeal: the customer is credited the full deposit.
    await LedgerEntriesEntity.writeDoubleLedgerEntries({
      referenceType: ReferenceType.WALLET_FUNDING,
      referenceId: walletFunding.id,
      senderId: BASE_NGN_USER_ID,
      recipientId: userId,
      currency,
      amount,
    });
  }

  const settled = await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id, status: from },
    {
      userId,
      amount,
      currency: currency as WalletFundingEntity["currency"],
      ...(providerMetadata ? { providerMetadata } : {}),
      status: WalletFundingStatus.SETTLED,
    },
  );
  if (!settled) {
    throw new Error(
      `wallet funding ${walletFunding.id} left ${from} before SETTLED stamp`,
    );
  }

  await recordFundingActivity(walletFunding.id, WalletFundingStatus.SETTLED, {
    fromStatus: from,
    userId,
  });
}

async function parkWalletFunding(
  walletFunding: WalletFundingEntity,
  {
    amount,
    currency,
    transaction,
    userId,
    reason,
  }: {
    amount: string;
    currency: string;
    transaction: PaystackTransaction;
    userId?: string;
    reason: PendingFundParkReason;
  },
): Promise<void> {
  // pending_funds first (idempotent): a crash before the status update just
  // leaves PROCESSING for the sweeper, which re-runs and re-parks safely.
  const pendingFund = await PendingFundEntity.insertData({
    amount,
    currency,
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    status: PendingFundStatus.PENDING,
    metadata: { reason, userId },
  });

  await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
    {
      amount,
      currency: currency as WalletFundingEntity["currency"],
      providerMetadata: {
        ...walletFunding?.providerMetadata,
        [WalletFundingStatus.AWAITING_APPROVAL]: transaction,
      },
      errorMessage: reason,
      status: WalletFundingStatus.AWAITING_APPROVAL,
    },
  );

  await ActivityEntity.recordActivity({
    referenceType: ReferenceType.PENDING_FUND,
    referenceId: pendingFund.id,
    status: PendingFundStatus.PENDING,
    metadata: { walletFundingId: walletFunding.id, reason },
  });
  await recordFundingActivity(
    walletFunding.id,
    WalletFundingStatus.AWAITING_APPROVAL,
    { reason },
  );
}

async function handleChargeFailed(data: PaystackTransaction): Promise<void> {
  const reference = data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", { data });
    return;
  }

  const walletFunding = await WalletFundingEntity.insertData({
    provider: Provider.PAYSTACK,
    providerReference: reference,
    paymentMethod:
      channelPaymentMethod[data.channel] ?? PaymentMethod.BANK_TRANSFER,
    amount: koboToNaira(data.amount),
    currency: data.currency as WalletFundingEntity["currency"],
    status: WalletFundingStatus.PENDING,
  });

  // never fail a row that has already moved money
  const posted = await LedgerEntriesEntity.hasEntry({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    direction: "credit",
  });
  if (posted) {
    logger.error("charge.failed for a funding that already posted entries", {
      reference,
      walletFundingId: walletFunding.id,
    });
    return;
  }

  for (const from of [
    WalletFundingStatus.PENDING,
    WalletFundingStatus.PROCESSING,
  ]) {
    const failed = await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: from },
      { status: WalletFundingStatus.FAILED },
    );
    if (failed) {
      await recordFundingActivity(
        walletFunding.id,
        WalletFundingStatus.FAILED,
        {
          fromStatus: from,
          reason: "charge.failed webhook",
        },
      );
      logger.info("wallet funding failed", { reference });
      return;
    }
  }

  logger.info("skipping charge.failed, funding not PENDING/PROCESSING", {
    reference,
    status: walletFunding.status,
  });
}

/**
 * Recovers rows a crashed or failed funding flow left behind:
 * PROCESSING (stale) -> SETTLED if entries exist, else re-run;
 * POSTED -> SETTLED.
 */
export async function sweepStuckWalletFundings(): Promise<void> {
  const stuck = await WalletFundingEntity.getStuck(STUCK_FUNDING_MINUTES);
  if (!stuck.length) return;

  logger.info("sweeping stuck wallet fundings", { count: stuck.length });

  for (const walletFunding of stuck) {
    try {
      await recoverWalletFunding(walletFunding);
    } catch (error: any) {
      logger.error("failed to recover stuck wallet funding", {
        walletFundingId: walletFunding.id,
        error: error?.message,
      });
    }
  }
}

async function recoverWalletFunding(
  walletFunding: WalletFundingEntity,
): Promise<void> {
  const credit = await LedgerEntriesEntity.findEntry({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    direction: "credit",
  });

  if (credit) {
    const settled = await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: walletFunding.status },
      { userId: credit.userId, status: WalletFundingStatus.SETTLED },
    );
    if (settled) {
      await recordFundingActivity(
        walletFunding.id,
        WalletFundingStatus.SETTLED,
        {
          fromStatus: walletFunding.status,
          recoveredBy: "sweeper",
        },
      );
      await resolveParkedPendingFund(walletFunding.id);
    }
    return;
  }

  if (walletFunding.status !== WalletFundingStatus.PROCESSING) {
    logger.error("critical: POSTED wallet funding has no entries", {
      walletFundingId: walletFunding.id,
    });
    return;
  }

  const released = await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
    { status: WalletFundingStatus.PENDING },
  );
  if (released) await processWalletFunding(walletFunding);
}

/** A parked funding resolved by ops may have crashed before its pending_fund was closed. */
export async function resolveParkedPendingFund(
  walletFundingId: string,
): Promise<void> {
  const pendingFund = await PendingFundEntity.getPendingFund({
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
  });
  if (!pendingFund) return;

  const resolved = await PendingFundEntity.transition(
    pendingFund.id,
    PendingFundStatus.PENDING,
    PendingFundStatus.RESOLVED,
  );
  if (resolved) {
    await ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.RESOLVED,
      metadata: { fromStatus: PendingFundStatus.PENDING, walletFundingId },
    });
  }
}

async function recordFundingActivity(
  walletFundingId: string,
  status: WalletFundingStatus,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await ActivityEntity.recordActivity({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
    status,
    metadata,
  });
}
