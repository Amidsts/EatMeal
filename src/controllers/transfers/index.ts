import { InternalError, RouteError } from "configs/errors";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { JournalEntity } from "models/journals/journal.entity";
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
import { compareValue } from "utils/money";

export async function createTransfer({
  quote,
  linkedAccountId,
  type,
  referenceType,
}: {
  quote: TransferQuoteEntity;
  linkedAccountId: string;
  type: TransferType;
  referenceType: MoneyReferenceType;
}): Promise<TransferEntity> {
  try {
    return await TransferEntity.create({
      type,
      referenceType,
      linkedAccountId,
      transferQuoteId: quote.id,
      originAmount: quote.originAmount,
      originCurrency: quote.originCurrency,
      destinationAmount: quote.destinationAmount,
      destinationCurrency: quote.destinationCurrency,
      senderId: quote.senderId,
      recipientId: quote.recipientId,
    }).save();
  } catch (error: any) {
    if (error?.code !== "23505") throw error;

    const transfer = await TransferEntity.findOneBy({
      transferQuoteId: quote.id,
    });
    if (!transfer) throw error;
    if (transfer.status === TransferStatus.SETTLED) {
      throw new InternalError(errors.TRANSFER_ALREADY_EXECUTED(transfer.id));
    }
    return transfer;
  }
}

export async function executeTransfer({
  transferId,
  pendingFundId,
}: {
  transferId: string;
  pendingFundId?: string;
}): Promise<void> {
  const transfer = await TransferEntity.findOneBy({ id: transferId });
  if (!transfer) throw new InternalError(errors.TRANSFER_NOT_FOUND.message);
  if (transfer.status === TransferStatus.SETTLED) {
    throw new InternalError(errors.TRANSFER_ALREADY_EXECUTED(transferId));
  }

  const journal = await JournalEntity.save({
    referenceType: transfer.referenceType,
  });

  await transferValue({ transfer, journalId: journal.id, pendingFundId });

  await TransferEntity.update(
    { id: transferId },
    { status: TransferStatus.SETTLED, journalId: journal.id },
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
  const { senderId, originAmount, originCurrency } = transfer;
  try {
    await AppDataSource.transaction(async (manager) => {
      if (senderId !== getBaseUserId(originCurrency)) {
        await manager.getRepository(AccountBalanceEntity).findOne({
          where: { userId: senderId, currency: originCurrency },
          lock: { mode: "pessimistic_write" },
        });
        const { availableBalance } = await getAccountBalanceAndPendingFunds(
          { userId: senderId, currency: originCurrency, pendingFundId },
          manager,
        );
        if (compareValue(availableBalance, originAmount) < 0) {
          throw new RouteError(errors.WALLET_INSUFFICIENT_BALANCE, 400);
        }
      }

      await LedgerEntriesEntity.writeLedgerEntries(transfer, journalId, manager);
    });
  } catch (error) {
    await TransferEntity.failTransfer(transfer.id);
    throw error;
  }
}
