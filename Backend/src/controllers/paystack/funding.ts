import { AppDataSource } from "models/datasource";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import { JournalEntity } from "models/journal/journal.entity";
import { EventType } from "models/journal/journal.types";
import { LedgerEntity } from "models/ledger/ledger.entity";
import {
  verifyPaystackTransaction,
  channelPaymentMethod,
} from "controllers/paystack/client";
import { Provider } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

export async function processChargeEvent(payload: {
  event: string;
  data: Record<string, any>;
}): Promise<void> {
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

async function handleChargeSuccess(data: Record<string, any>): Promise<void> {
  const reference = data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", { data });
    return;
  }

  let transaction: Record<string, any>;
  try {
    transaction = await verifyPaystackTransaction(reference);
  } catch (error) {
    await failWalletFunding(reference);
    logger.error("failed to verify paystack transaction", {
      reference,
      error: error.message,
    });
    throw error;
  }

  logger.info("verified paystack transaction", { reference, transaction });

  const wallet = await resolveWallet(reference, transaction);
  if (!wallet) {
    logger.error("could not resolve wallet for successful paystack charge", {
      reference,
      customerCode: transaction.customer?.customer_code,
    });
    return;
  }

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet:fund:${wallet.id}`,
  );
  if (lockExists) {
    throw new Error(`wallet funding lock held for wallet ${wallet.id}`);
  }

  try {
    await creditWalletFunding({ wallet, reference, transaction });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function resolveWallet(
  reference: string,
  transaction: Record<string, any>,
): Promise<WalletEntity> {
  let wallet;
  const walletFunding = await WalletFundingEntity.getWalletFunding({
    providerReference: reference,
  });
  if (walletFunding) {
    wallet = WalletEntity.getWallet({ id: walletFunding.walletId });
    return wallet;
  }

  const customerCode = transaction.customer?.customer_code;
  const bankAccount = await BankAccountEntity.getBankAccount({
    customerCode,
    provider: Provider.PAYSTACK,
  });
  if (!bankAccount) {
    //ideally, this should not happen
    logger.error("no bank account matches customer_code", {
      reference,
      customerCode,
    });
    return wallet;
  }

  wallet = await WalletEntity.getWallet({
    userId: bankAccount.userId,
    type: WalletType.CUSTOMER,
  });

  if (!walletFunding) {
    await WalletFundingEntity.insertIfNotExists({
      walletId: wallet.id,
      userId: wallet.userId,
      provider: Provider.PAYSTACK,
      providerReference: reference,
      paymentMethod: channelPaymentMethod[transaction.channel],
      amount: transaction.amount / 100,
      currency: transaction.currency,
      status: WalletFundingStatus.PENDING,
    });
  }
  return wallet;
}

async function failWalletFunding(reference: string): Promise<void> {
  const walletFunding = await WalletFundingEntity.getWalletFunding({
    providerReference: reference,
  });
  if (!walletFunding || walletFunding.status !== WalletFundingStatus.PENDING) {
    logger.info("skipping failWalletFunding, no matching pending attempt", {
      reference,
      status: walletFunding?.status,
    });
    return;
  }

  await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id },
    {
      status: WalletFundingStatus.FAILED,
    },
  );
  logger.info("wallet funding failed", { reference });
}

async function creditWalletFunding({
  wallet,
  reference,
  transaction,
}: {
  wallet: WalletEntity;
  reference: string;
  transaction: Record<string, any>;
}): Promise<void> {
  const LEDGER_REASON = "wallet_funding";
  const amount = transaction.amount / 100;

  const walletFunding = await WalletFundingEntity.getWalletFunding({
    providerReference: reference,
  });
  if (!walletFunding) {
    logger.error("no wallet_funding record for processing", { reference });
    return;
  }

  if (walletFunding.status === WalletFundingStatus.SETTLED) {
    logger.info("wallet funding already processed", {
      reference,
      walletFundingId: walletFunding.id,
    });
    return;
  } else if (
    walletFunding.status === WalletFundingStatus.FAILED ||
    walletFunding.status === WalletFundingStatus.CANCELLED
  ) {
    logger.info("wallet funding has a FAILED status", {
      reference,
    });
    return;
  }

  const baseWallet = await WalletEntity.getSystemWallet(
    WalletType.BASE,
    wallet.currency,
  );

  await AppDataSource.transaction(async (manager) => {
    const journal = await JournalEntity.createJournal(manager, {
      eventType: EventType.WALLET_FUNDING,
      eventId: walletFunding.id,
    });

    await LedgerEntity.createLedgerEntries(manager, [
      {
        walletId: baseWallet.id,
        journalId: journal.id,
        amount: -amount,
        referenceId: reference,
        reason: LEDGER_REASON,
      },
      {
        walletId: wallet.id,
        journalId: journal.id,
        amount,
        referenceId: reference,
        reason: LEDGER_REASON,
      },
    ]);

    await WalletEntity.creditBalance(manager, baseWallet.id, -amount);
    await WalletEntity.creditBalance(manager, wallet.id, amount);

    await manager.getRepository(WalletFundingEntity).update(
      { id: walletFunding.id },
      {
        status: WalletFundingStatus.SETTLED,
        journalId: journal.id,
        providerMetadata: transaction,
      },
    );
  });

  logger.info("wallet funded", { walletId: wallet.id, reference, amount });
  // TODO: notify the customer (push/in-app) — no wallet-event notification path
  // exists yet, workers/notification.ts currently only handles newMeal alerts
}

async function handleChargeFailed(data: Record<string, any>): Promise<void> {
  const reference = data?.reference;
  if (!reference) {
    logger.error("paystack charge event missing reference", { data });
    return;
  }

  try {
    await failWalletFunding(reference);
  } catch (error) {
    logger.error("failed to verify paystack transaction", {
      reference,
      error: error.message,
    });
  }
}

/**
 * §8 — card/USSD attempts initiated but never confirmed or failed. Not wired
 * to a scheduler yet — call this from a cron/periodic-job runner once one
 * exists in this codebase (same as the webhook-event sweeper).
 */
export async function sweepStuckWalletFundings(
  olderThanMinutes: number = 30,
): Promise<void> {
  const stuck = await WalletFundingEntity.getStuckPending(olderThanMinutes);
  if (!stuck.length) return;

  logger.info("expiring stuck wallet funding attempts", {
    count: stuck.length,
  });

  for (const funding of stuck) {
    await WalletFundingEntity.updateWalletFunding(
      { id: funding.id },
      { status: WalletFundingStatus.FAILED, errorMessage: "expired" },
    );
  }
}
