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
import { compareValue } from "utils/money";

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
  pendingFundId,
  beforeTransferValue,
}: {
  transferId: string;
  pendingFundId?: string;
  beforeTransferValue?: () => Promise<void>;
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

  const hasLedgerEntries = await LedgerEntriesEntity.existsBy({ journalId });
  if (!hasLedgerEntries) {
    await beforeTransferValue?.();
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
  //TODO: throw if sender and recipient are the same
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

      await LedgerEntriesEntity.writeLedgerEntries(
        transfer,
        journalId,
        manager,
      );
    });
  } catch (error) {
    await TransferEntity.failTransfer(transfer.id);
    throw error;
  }
}
