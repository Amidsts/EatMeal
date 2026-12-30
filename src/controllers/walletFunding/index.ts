import { LessThan, Not } from "typeorm";
import { InternalError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import {
  channelPaymentMethod,
  fetchPaystackTransaction,
} from "controllers/paystack/client";
import { PaystackTransactionResponse } from "controllers/paystack/types_paystack";
import { executeTransfer, reverseTransfer } from "controllers/transfers";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { ActivityEntity } from "models/activity/activity.entity";
import { JournalEntity } from "models/journals/journal.entity";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { Nubans } from "models/nuban/nuban.entity";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { TransferEntity } from "models/transfers/transfer.entity";
import {
  MoneyReferenceType,
  TransferStatus,
  TransferType,
} from "models/transfers/transfer.types";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  PaymentMethod,
  WalletFundingStatus,
} from "models/walletFunding/wallet_funding.types";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";
import { addValue, compareValue, koboToNaira } from "utils/money";
import { Currency, Provider } from "utils/types";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

export async function processWalletFunding(reference: string): Promise<void> {
  const transaction = await fetchPaystackTransaction(reference);
  if (transaction.status !== "success") {
    throw new InternalError(
      errors.WALLET_FUNDING_TRANSACTION_NOT_SUCCESSFUL(
        reference,
        transaction.status,
      ),
    );
  }

  const { userId } = await getNuban(reference, transaction);

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet_funding:${userId}`,
    1000 * 60 * 5,
  );
  if (lockExists) {
    throw new InternalError(errors.WALLET_FUNDING_IN_PROGRESS);
  }

  try {
    const walletFunding = await WalletFundingEntity.getWalletFunding({
      providerReference: reference,
    });
    if (walletFunding && walletFunding.status !== WalletFundingStatus.PENDING) {
      logger.info("wallet funding already processed, skipping", {
        walletFundingId: walletFunding.id,
        status: walletFunding.status,
      });
      return;
    }

    const { transfer, walletFundingId } = walletFunding
      ? await resumeFunding(walletFunding)
      : await prepareFundingParams({ reference, transaction, userId });

    await performTransfer({ walletFundingId, transfer });

    const status = await updateWalletFunding({
      walletFundingId,
      transfer,
      transaction,
    });

    ActivityEntity.recordActivity({
      referenceType: ReferenceType.WALLET_FUNDING,
      referenceId: walletFundingId,
      status,
      metadata: { userId, transferId: transfer.id },
    }).catch((e) => {
      logger.error(e.message);
    });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function failWalletFunding(reference: string): Promise<void> {
  const { status: providerStatus, gateway_response: reason } =
    await fetchPaystackTransaction(reference);
  if (providerStatus !== "failed") {
    logger.info("charge.failed does not match paystack status, ignoring", {
      reference,
      providerStatus,
    });
    return;
  }

  const walletFunding = await WalletFundingEntity.getWalletFunding({
    providerReference: reference,
  });
  if (!walletFunding) {
    logger.info("charge failed before any wallet funding was created", {
      reference,
      reason,
    });
    return;
  }

  const { id: walletFundingId, transferId, userId } = walletFunding;
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet_funding:${userId}`,
    1000 * 60 * 5,
  );
  if (lockExists) {
    throw new InternalError(errors.WALLET_FUNDING_IN_PROGRESS);
  }

  try {
    const transfer = await TransferEntity.findOneByOrFail({ id: transferId });
    const { journalId } = transfer;
    const hasLedgerEntries =
      !!journalId && (await LedgerEntriesEntity.existsBy({ journalId }));

    let reverseTransferId: string | undefined;
    if (hasLedgerEntries) {
      logger.error(
        "charge.failed for a wallet funding that moved money, reversing",
        { walletFundingId, reference },
      );
      const reversedTransfer = await reverseWalletFunding({
        walletFundingId,
        transfer,
      });
      reverseTransferId = reversedTransfer.id;
    }

    await Promise.all([
      TransferEntity.failTransfer(transferId),
      PendingFundEntity.update(
        {
          referenceType: PendingFundReferenceType.WALLET_FUNDING,
          referenceId: walletFundingId,
          status: PendingFundStatus.PENDING,
        },
        { status: PendingFundStatus.CANCELED },
      ),
      WalletFundingEntity.updateWalletFunding(
        { id: walletFundingId, status: Not(WalletFundingStatus.FAILED) },
        {
          status: WalletFundingStatus.FAILED,
          errorMessage: reason,
          reverseTransferId,
        },
      ),
    ]);

    ActivityEntity.recordActivity({
      referenceType: ReferenceType.WALLET_FUNDING,
      referenceId: walletFundingId,
      status: WalletFundingStatus.FAILED,
      metadata: { reason, reverseTransferId },
    }).catch((e) => {
      logger.error(e.message);
    });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function reverseWalletFunding({
  walletFundingId,
  transfer,
}: {
  walletFundingId: string;
  transfer: TransferEntity;
}): Promise<TransferEntity> {
  const pendingFund = await PendingFundEntity.findOneBy({
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
    status: PendingFundStatus.PENDING,
  });
  const isReversed = await LedgerEntriesEntity.existsBy({
    journalId: transfer.journalId!,
    userId: transfer.recipientId,
    amount: LessThan("0"),
  });
  return isReversed
    ? await TransferEntity.findOneOrFail({
        where: {
          type: TransferType.REVERSAL,
          referenceType: MoneyReferenceType.WALLET_FUNDING,
          referenceId: walletFundingId,
          status: Not(TransferStatus.FAILED),
        },
        order: { createdAt: "DESC" },
      })
    : await reverseTransfer({ transfer, pendingFundId: pendingFund?.id });
}

async function getNuban(
  reference: string,
  transaction: PaystackTransactionResponse,
): Promise<Nubans> {
  const customerCode = transaction.customer?.customer_code;
  const nuban = customerCode
    ? await Nubans.getNuban({ customerCode, provider: Provider.PAYSTACK })
    : null;
  if (!nuban) {
    logger.error("no nuban matches wallet funding", {
      reference,
      customerCode,
      amountKobo: transaction.amount,
    });
    throw new InternalError(errors.WALLET_FUNDING_NUBAN_NOT_FOUND(reference));
  }

  return nuban;
}

async function prepareFundingParams({
  reference,
  transaction,
  userId,
}: {
  reference: string;
  transaction: PaystackTransactionResponse;
  userId: string;
}): Promise<{ transfer: TransferEntity; walletFundingId: string }> {
  const currency = transaction.currency.toUpperCase() as Currency;
  const amount = koboToNaira(transaction.amount);
  const journal = await JournalEntity.save({
    referenceType: MoneyReferenceType.WALLET_FUNDING,
  });
  const transfer = await TransferEntity.create({
    type: TransferType.WALLET_FUNDING,
    referenceType: MoneyReferenceType.WALLET_FUNDING,
    journalId: journal.id,
    originAmount: amount,
    currency,
    destinationAmount: amount,
    senderId: getBaseUserId(currency),
    recipientId: userId,
  }).save();

  const walletFunding = await WalletFundingEntity.insertData({
    userId,
    provider: Provider.PAYSTACK,
    providerReference: reference,
    paymentMethod:
      channelPaymentMethod[transaction.channel] ?? PaymentMethod.BANK_TRANSFER,
    transferId: transfer.id,
  });

  const walletFundingId = walletFunding?.id as string;
  await TransferEntity.update(
    { id: transfer.id },
    { referenceId: walletFundingId },
  );

  return { transfer, walletFundingId };
}

async function resumeFunding({
  id: walletFundingId,
  transferId,
}: WalletFundingEntity): Promise<{
  transfer: TransferEntity;
  walletFundingId: string;
}> {
  const transfer = await TransferEntity.findOneByOrFail({ id: transferId });
  if (transfer.status === TransferStatus.FAILED) {
    transfer.status = TransferStatus.PENDING;
  }
  transfer.referenceId = walletFundingId;
  await transfer.save();

  return { transfer, walletFundingId };
}

async function updateWalletFunding({
  walletFundingId,
  transfer,
  transaction,
}: {
  walletFundingId: string;
  transfer: TransferEntity;
  transaction: PaystackTransactionResponse;
}) {
  const isHeld = await PendingFundEntity.existsBy({
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
  });
  const status = isHeld
    ? WalletFundingStatus.AWAITING_APPROVAL
    : WalletFundingStatus.SETTLED;
  await WalletFundingEntity.updateWalletFunding(
    { id: walletFundingId },
    {
      status,
      journalId: transfer.journalId,
      providerMetadata: { [status]: transaction },
      ...(isHeld && { errorMessage: "max balance exceeded" }),
    },
  );

  return status;
}

async function performTransfer({
  walletFundingId,
  transfer,
}: {
  walletFundingId: string;
  transfer: TransferEntity;
}): Promise<void> {
  if (transfer.status === TransferStatus.SETTLED) return;

  const hasLedgerEntries = await LedgerEntriesEntity.existsBy({
    journalId: transfer.journalId!,
  });

  await executeTransfer({ transferId: transfer.id, hasLedgerEntries });
  //runsideEffect
  await blockAmountAsPendingFunds({ walletFundingId, transfer });
}

async function blockAmountAsPendingFunds({
  walletFundingId,
  transfer,
}: {
  walletFundingId: string;
  transfer: TransferEntity;
}): Promise<void> {
  const { recipientId: userId, destinationAmount: amount, currency } = transfer;
  const maxBalance = await getNumberConfig(ConfigKeys.WALLET_MAX_BALANCE, 0);
  if (maxBalance <= 0) return;

  const reference = {
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
  };
  if (await PendingFundEntity.existsBy(reference)) return;

  const account = await AccountBalanceEntity.findOneBy({ userId, currency });
  const newBalance = addValue(account?.balance ?? "0", amount);
  if (compareValue(newBalance, maxBalance) <= 0) return;

  await PendingFundEntity.save({ ...reference, userId, amount, currency });
}
