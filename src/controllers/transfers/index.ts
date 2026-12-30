import { InternalError, RouteError } from "configs/errors";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId } from "models/ledgerEntries/type";
import { TransferEntity } from "models/transfers/transfer.entity";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import {
  MoneyReferenceType,
  TransferStatus,
  TransferType,
} from "models/transfers/transfer.types";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";
import { compareValue, negateValue } from "utils/money";

const logger = createLogger(ModuleType.Controller, "TRANSFER");

export async function createTransfer({
  quote,
  journalId,
  linkedAccountId,
  type,
  referenceType,
}: {
  quote: TransferQuoteEntity;
  journalId: string;
  linkedAccountId: string;
  type: TransferType;
  referenceType: MoneyReferenceType;
}): Promise<TransferEntity> {
  try {
    return await TransferEntity.create({
      type,
      referenceType,
      journalId,
      linkedAccountId,
      transferQuoteId: quote.id,
      originAmount: quote.originAmount,
      currency: quote.currency,
      destinationAmount: quote.destinationAmount,
      senderId: quote.senderId,
      recipientId: quote.recipientId,
    }).save();
  } catch (error: any) {
    if (error?.code !== "23505") throw error;

    const transfer = await TransferEntity.findOneBy({
      transferQuoteId: quote.id,
    });
    if (!transfer) throw error;
    if (transfer.status === TransferStatus.FAILED) {
      throw new RouteError(errors.TRANSFER_ALREADY_EXECUTED);
    }
    return transfer;
  }
}

export async function executeTransfer({
  transferId,
  hasLedgerEntries = false,
  pendingFundId,
}: {
  transferId: string;
  hasLedgerEntries?: boolean;
  pendingFundId?: string;
}): Promise<void> {
  const transfer = await TransferEntity.findOneBy({ id: transferId });
  if (!transfer) throw new InternalError(errors.TRANSFER_NOT_FOUND);
  if (transfer.status !== TransferStatus.PENDING) {
    throw new InternalError(errors.TRANSFER_ALREADY_EXECUTED);
  }

  const { journalId } = transfer;
  if (!journalId) {
    throw new InternalError(
      errors.TRANSFER_INVARIANT_VIOLATION("transfer has no journal"),
    );
  }

  if (!hasLedgerEntries) {
    await transferValue({ transfer, journalId, pendingFundId });
  }

  await TransferEntity.update(
    { id: transferId },
    { status: TransferStatus.SETTLED },
  );
}

export async function transferValue({
  transfer,
  journalId,
  pendingFundId,
}: {
  transfer: TransferEntity;
  journalId: string;
  pendingFundId?: string;
}): Promise<void> {
  const { senderId, originAmount, currency } = transfer;

  try {
    await AppDataSource.transaction(async (manager) => {
      if (senderId !== getBaseUserId(currency)) {
        await manager.getRepository(AccountBalanceEntity).findOne({
          where: { userId: senderId, currency },
          lock: { mode: "pessimistic_write" },
        });
        const { availableBalance } = await getAccountBalanceAndPendingFunds(
          { userId: senderId, currency, pendingFundId },
          manager,
        );
        if (compareValue(availableBalance, originAmount) < 0) {
          throw new RouteError(errors.WALLET_INSUFFICIENT_BALANCE, 400);
        }
      }

      await manager.getRepository(LedgerEntriesEntity).insert([
        {
          journalId,
          userId: transfer.senderId,
          currency: transfer.currency,
          amount: negateValue(transfer.originAmount),
        },
        {
          journalId,
          userId: transfer.recipientId,
          currency: transfer.currency,
          amount: transfer.destinationAmount,
        },
      ]);
    });
  } catch (error: any) {
    logger.error("transfer value error", {
      transferId: transfer.id,
      journalId,
      type: transfer.type,
      error: error?.message,
    });

    const isFailed = await failTransfer({ transfer, journalId });
    if (isFailed) throw error;
  }
}

async function failTransfer({
  transfer,
  journalId,
}: {
  transfer: TransferEntity;
  journalId: string;
}): Promise<boolean> {
  const ledgerEntriesCount = await LedgerEntriesEntity.countBy({ journalId });
  const movedValueCount = transfer.type === TransferType.REVERSAL ? 4 : 2;
  if (ledgerEntriesCount === movedValueCount) return false;

  logger.error("no money moved, failing transfer", {
    transferId: transfer.id,
    journalId,
    type: transfer.type,
    ledgerEntriesCount,
  });
  await TransferEntity.failTransfer(transfer.id);
  return true;
}

export async function reverseTransfer({
  transfer,
  pendingFundId,
}: {
  transfer: TransferEntity;
  pendingFundId?: string;
}): Promise<TransferEntity> {
  const { journalId } = transfer;
  if (!journalId) {
    throw new InternalError(
      errors.TRANSFER_INVARIANT_VIOLATION("transfer has no journal"),
    );
  }

  const reversedTransfer = await TransferEntity.create({
    type: TransferType.REVERSAL,
    referenceType: transfer.referenceType,
    referenceId: transfer.referenceId,
    linkedAccountId: transfer.linkedAccountId,
    originAmount: transfer.destinationAmount,
    currency: transfer.currency,
    destinationAmount: transfer.originAmount,
    senderId: transfer.recipientId,
    recipientId: transfer.senderId,
    journalId: transfer.journalId
  }).save();

  await transferValue({ transfer: reversedTransfer, journalId, pendingFundId });

  //settle reverse transfer
   await TransferEntity.update(
     { id: reversedTransfer.id },
     { status: TransferStatus.SETTLED },
   );
  return reversedTransfer;
}
