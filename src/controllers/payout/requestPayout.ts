import { IsNull } from "typeorm";
import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { getProviderHandler, providerHandlers } from "controllers/providers";
import { createTransfer, executeTransfer } from "controllers/transfers";
import { ActivityEntity } from "models/activity/activity.entity";
import { JournalEntity } from "models/journals/journal.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import { TransferEntity } from "models/transfers/transfer.entity";
import {
  MoneyReferenceType,
  TransferStatus,
  TransferType,
} from "models/transfers/transfer.types";
import createLogger, { ModuleType } from "utils/logger";
import { addValue, compareValue, toMoney } from "utils/money";
import { errors } from "utils/errors";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Controller, "PAYOUT");

export async function createPayoutQuote({
  userId,
  amount,
  linkedAccountId,
}: {
  userId: string;
  amount: string;
  linkedAccountId: string;
}): Promise<TransferQuoteEntity> {
  const payoutAmount = toMoney(amount);
  const minAmount = await getNumberConfig(ConfigKeys.PAYOUT_MIN_AMOUNT, 100);
  if (compareValue(payoutAmount, minAmount) < 0) {
    throw new RouteError(
      errors.PAYOUT_BELOW_MINIMUM(minAmount),
      400,
    );
  }

  const linkedAccount = await LinkedAccountEntity.findOneBy({
    id: linkedAccountId,
    userId,
  });
  if (!linkedAccount || !linkedAccount.bankAccountId) {
    throw new RouteError(errors.PAYOUT_ACCOUNT_MISSING, 400);
  }

  await ensurePayoutAffordable(userId, payoutAmount, Currency.NGN);

  return TransferQuoteEntity.save({
    originAmount: payoutAmount,
    currency: Currency.NGN,
    destinationAmount: payoutAmount,
    senderId: userId,
    recipientId: getBaseUserId(Currency.NGN),
    linkedAccountId,
  });
}

export async function requestPayout(
  transferQuoteId: string,
  userId: string,
): Promise<Payouts> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `payout:${userId}`,
  );
  if (lockExists) {
    throw new RouteError(errors.PAYOUT_IN_PROGRESS, 400);
  }

  let payout: Payouts;
  try {
    const quote = await verifyPayoutIsAllowed({ transferQuoteId, userId });

    const journal = await JournalEntity.save({
      referenceType: MoneyReferenceType.PAYOUT,
    });
    const transfer = await createTransfer({
      quote,
      journalId: journal.id,
      linkedAccountId: quote.linkedAccountId,
      type: TransferType.PAYOUT,
      referenceType: MoneyReferenceType.PAYOUT,
    });
    const { provider } = await getProviderHandler();
    payout = await Payouts.insertData({
      userId,
      provider,
      transferId: transfer.id,
      transferQuoteId: quote.id,
      linkedAccountId: quote.linkedAccountId,
    });
    if (payout.status === PayoutStatus.SETTLED) return payout;

    if (transfer.status === TransferStatus.PENDING) {
      try {
        await executeTransfer({
          transferId: transfer.id,
          beforeTransferValue: () => ensureQuoteIsPayable(quote),
        });
      } catch (error: any) {
        const { status } = await TransferEntity.findOneByOrFail({
          id: transfer.id,
        });
        if (status === TransferStatus.FAILED) {
          await Payouts.update(
            { id: payout.id, status: PayoutStatus.PENDING },
            { status: PayoutStatus.FAILED, errorMessage: error.message },
          );
        }
        throw error;
      }
    }

    await Promise.all([
      TransferQuoteEntity.update(
        { id: quote.id, transferId: IsNull() },
        { transferId: transfer.id },
      ),
      Payouts.update({ id: payout.id }, { status: PayoutStatus.PROCESSING }),
    ]);

    ActivityEntity.recordActivity({
      referenceType: ReferenceType.PAYOUT,
      referenceId: payout.id,
      status: PayoutStatus.PROCESSING,
    }).catch((e) => {
      logger.error(e.message);
    });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }

  await submitPayout(payout);
  return (await Payouts.getPayout({ id: payout.id }))!;
}

export async function submitPayout(payout: Payouts): Promise<void> {
  const [{ bankAccount }, transfer] = await Promise.all([
    LinkedAccountEntity.findOneOrFail({
      where: { id: payout.linkedAccountId },
      relations: { bankAccount: true },
    }),
    TransferEntity.findOneByOrFail({ id: payout.transferId }),
  ]);

  try {
    const handler = providerHandlers[payout.provider];
    const result = await handler.initiatePayout({
      amount: transfer.originAmount,
      currency: transfer.currency,
      recipientCode: bankAccount.recipientCode,
      reference: payout.id,
    });
    await Payouts.update(
      { id: payout.id, status: PayoutStatus.PROCESSING },
      {
        status: PayoutStatus.SENT_FOR_PAYOUT,
        providerTransferId: result.providerTransferId,
        metadata: {
          ...payout.metadata,
          [PayoutStatus.SENT_FOR_PAYOUT]: result.data,
        },
      },
    );
  } catch (error: any) {
    logger.error(
      "payout provider outcome unknown",
      {
        error: error?.message,
      },
    );
  }
}

async function   verifyPayoutIsAllowed({
  transferQuoteId,
  userId,
}: {
  transferQuoteId: string;
  userId: string;
}): Promise<TransferQuoteEntity> {
  const quote = await TransferQuoteEntity.findOneBy({
    id: transferQuoteId,
    senderId: userId,
  });
  if (!quote) throw new RouteError(errors.TRANSFER_QUOTE_NOT_FOUND, 404);
  if (quote.transferId) {
    throw new RouteError(errors.TRANSFER_QUOTE_USED, 409);
  }

  return quote;
}

async function ensureQuoteIsPayable(quote: TransferQuoteEntity): Promise<void> {
  if (
    compareValue(quote.originAmount, 0) <= 0 ||
    compareValue(quote.destinationAmount, 0) <= 0
  ) {
    throw new RouteError(
      errors.TRANSFER_QUOTE_AMOUNT_NOT_POSITIVE,
      400,
    );
  }

  await ensurePayoutAffordable(
    quote.senderId,
    quote.originAmount,
    quote.currency,
  );
}

async function ensurePayoutAffordable(
  userId: string,
  amount: string,
  currency: Currency,
): Promise<void> {
  const { availableBalance } = await getAccountBalanceAndPendingFunds({
    userId,
    currency,
  });
  if (compareValue(availableBalance, amount) < 0) {
    throw new RouteError(errors.WALLET_INSUFFICIENT_BALANCE, 400);
  }

  const maxAmount = await getNumberConfig(ConfigKeys.PAYOUT_MAX_AMOUNT, 0);
  if (maxAmount > 0 && compareValue(amount, maxAmount) > 0) {
    throw new RouteError(
      errors.PAYOUT_ABOVE_MAXIMUM(maxAmount),
      400,
    );
  }

  const dailyLimit = await getNumberConfig(ConfigKeys.PAYOUT_DAILY_LIMIT, 0);
  if (dailyLimit <= 0) return;

  const withdrawnToday = await Payouts.getDailyTotal(userId);
  const value = addValue(withdrawnToday, amount);
  if (compareValue(value, dailyLimit) > 0) {
    throw new RouteError(errors.PAYOUT_DAILY_LIMIT_EXCEEDED, 400);
  }
}
