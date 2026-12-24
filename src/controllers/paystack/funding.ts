import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { Nubans } from "models/nuban/nuban.entity";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  PaymentMethod,
  WalletFundingStatus,
} from "models/walletFunding/wallet_funding.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { PendingFundParkReason } from "models/pendingFund/pending_fund.types";
import { ActivityEntity } from "models/activity/activity.entity";
import { parkWalletFunding } from "controllers/walletFunding";
import { channelPaymentMethod } from "controllers/paystack/client";
import { handlePaystackTransaction } from "controllers/paystack/handlePaystackTransaction";
import {
  PaystackChargeWebhookEvent,
  PaystackTransactionResponse,
} from "./types_paystack";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { Provider } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";
import { addValue, compareValue } from "utils/money";
import { In } from "typeorm";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

export async function processChargeEvent(
  payload: PaystackChargeWebhookEvent,
): Promise<void> {
  const reference = payload.data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", {
      data: payload.data,
    });
    return;
  }

  const walletFunding = await WalletFundingEntity.insertData({
    provider: Provider.PAYSTACK,
    providerReference: reference,
    paymentMethod:
      channelPaymentMethod[payload.data.channel] ?? PaymentMethod.BANK_TRANSFER,
    amount: String(payload.data.amount / 100),
    currency:
      payload.data.currency.toUpperCase() as WalletFundingEntity["currency"],
  });

  switch (payload.event) {
    case "charge.success":
      await handleChargeSuccess(payload.data, walletFunding!);
      break;

    case "charge.failed":
      await handleChargeFailed(payload.data, walletFunding!);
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
async function handleChargeSuccess(
  data: PaystackTransactionResponse,
  walletFunding: WalletFundingEntity
): Promise<void> {
  logger.info("processing succesful charge event", { ...data });
  if (
    ![WalletFundingStatus.PENDING, WalletFundingStatus.SUBMITTED].includes(
      walletFunding!.status,
    )
  ) {
    logger.info("wallet funding not PENDING, skipping", {
      walletFundingId: walletFunding!.id,
    });
    return;
  }

  await processWalletFunding(walletFunding!, data);
}

/**
 * providerMetadata stores the webhook payload per status. processStaleWalletFundings re-runs
 * without a webhook payload, so no metadata is written on that path.
 */
function webhookMetadata(
  walletFunding: WalletFundingEntity,
  status: string,
  webhookData?: PaystackTransactionResponse,
): Pick<Partial<WalletFundingEntity>, "providerMetadata"> {
  if (!webhookData) return {};
  return {
    providerMetadata: {
      ...walletFunding.providerMetadata,
      [status]: webhookData,
    },
  };
}

export async function processWalletFunding(
  walletFunding: WalletFundingEntity,
  webhookData?: PaystackTransactionResponse,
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
      await handlePaystackTransaction.fetchPaystackTransaction(reference);

    const nuban = await Nubans.getNuban({
      customerCode: transaction.customer?.customer_code,
      provider: Provider.PAYSTACK,
    });
    if (!nuban) {
      logger.error("no bank account matches customer_code, parking", {
        reference,
        customerCode: transaction.customer?.customer_code,
      });
      await parkWalletFunding({
        walletFunding,
        webhookData,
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
      {
        status: WalletFundingStatus.PROCESSING,
        userId: nuban.userId,
        amount: String(transaction.amount / 100),
        ...webhookMetadata(
          walletFunding,
          WalletFundingStatus.PROCESSING,
          webhookData,
        ),
      },
    );
    if (!claimed) {
      logger.info("wallet funding already claimed, skipping", {
        walletFundingId: walletFunding.id,
      });
      return;
    }

    await verifyWalletFundingTransaction(
      walletFunding,
      transaction,
      webhookData,
    );

    try {
      await creditWalletFunding({
        walletFunding,
        webhookData,
      });

      logger.info("wallet funded", { walletFundingId: walletFunding.id });
    } catch (error: any) {
      const hasEntries = await LedgerEntriesEntity.hasEntries({
        referenceType: ReferenceType.WALLET_FUNDING,
        referenceId: walletFunding.id,
        userId: walletFunding.userId,
      });
      if (hasEntries) {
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

      // left PROCESSING: processStaleWalletFundings re-runs it after STUCK_FUNDING_MINUTES
      logger.error("wallet funding failed before posting", {
        walletFundingId: walletFunding.id,
        error: error?.message,
      });
      throw error;
    }

    // TODO: notify the customer (push/in-app) — no wallet-event notification path
    // exists yet, workers/notification.ts currently only handles newMeal alerts
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function verifyWalletFundingTransaction(
  walletFunding: WalletFundingEntity,
  transaction: PaystackTransactionResponse,
  webhookData?: PaystackTransactionResponse,
) {
  const { amount, currency, providerReference, userId } = walletFunding;

  if (transaction?.status === "failed") {
    await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
      {
        ...webhookMetadata(walletFunding, transaction.status, webhookData),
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
      transaction: transaction.reference,
      status: transaction?.status,
    });
    await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
      {
        status: WalletFundingStatus.PENDING,
        ...webhookMetadata(walletFunding, transaction.status, webhookData),
      },
    );
    return;
  }

  const maxBalance = await getNumberConfig(ConfigKeys.WALLET_MAX_BALANCE, 0);
  if (maxBalance > 0) {
    const userAccountBalance = await AccountBalanceEntity.findOneBy({
      userId: userId,
      currency: currency,
    });
    const newUserBalance = addValue(userAccountBalance?.balance ?? "0", amount);
    if (compareValue(newUserBalance, maxBalance) > 0) {
      logger.info("wallet funding exceed max balance, parking", {
        providerReference,
        userId,
        maxBalance,
      });
      await parkWalletFunding({
        walletFunding,
        webhookData,
        reason: PendingFundParkReason.MAX_BALANCE,
      });
      
      // TODO: send notification to the customer to increase their deposit limit
      // or process a refund
      return;
    }
  }
}

export async function creditWalletFunding({
  walletFunding,
  webhookData,
}: {
  walletFunding: WalletFundingEntity;
  webhookData?: PaystackTransactionResponse;
}): Promise<void> {
  const { userId, amount, currency, id, status } = walletFunding;
  const hasEntries = await LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    userId,
  });
  if (!hasEntries) {
    // NOTE: Fee absorbed by EatMeal: the customer is credited the full deposit.
    await LedgerEntriesEntity.writeDoubleLedgerEntries({
      referenceType: ReferenceType.WALLET_FUNDING,
      referenceId: walletFunding.id,
      senderId: getBaseUserId(currency),
      recipientId: userId,
      currency,
      amount,
    });
  }

  const settled = await WalletFundingEntity.updateWalletFunding(
    { id, status },
    {
      userId,
      amount,
      currency: currency as WalletFundingEntity["currency"],
      ...webhookMetadata(
        walletFunding,
        WalletFundingStatus.SETTLED,
        webhookData,
      ),
      status: WalletFundingStatus.SETTLED,
    },
  );
  if (!settled) {
    throw new Error(`wallet funding could not be SETTLED`);
  }

  await recordFundingActivity(walletFunding.id, WalletFundingStatus.SETTLED, {
    fromStatus: status,
    userId,
  });
}

async function handleChargeFailed(
  data: PaystackTransactionResponse,
  walletFunding: WalletFundingEntity,
): Promise<void> {
  const hasEntries = await LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding!.id,
    userId: walletFunding!.userId,
  });
  if (hasEntries) {
    // TODO: process refund for failed charge
    logger.error("charge.failed for a funding that already posted entries", {
      walletFundingId: walletFunding!.id,
    });
    return;
  }

  const updated = await WalletFundingEntity.updateWalletFunding(
    {
      id: walletFunding!.id,
      status: In([WalletFundingStatus.PENDING, WalletFundingStatus.PROCESSING]),
    },
    { status: WalletFundingStatus.FAILED },
  );
  if (updated) {
    await recordFundingActivity(walletFunding!.id, WalletFundingStatus.FAILED, {
      fromStatus: walletFunding!.status,
      reason: "charge.failed webhook",
    });
    return;
  }

  logger.info("skipping charge.failed, funding not PENDING/PROCESSING", {
    status: walletFunding!.status,
  });
}

export async function recordFundingActivity(
  walletFundingId: string,
  status: WalletFundingStatus,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  ActivityEntity.recordActivity({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
    status,
    metadata,
  }).catch((e) => {
    logger.error(e.message);
  });
}
