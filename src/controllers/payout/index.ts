import { MoreThan } from "typeorm";
import { validate as isUuid } from "uuid";
import { InternalError } from "configs/errors";
import { PaystackTransfer } from "controllers/paystack/types_paystack";
import { transferValue } from "controllers/transfers";
import { ActivityEntity } from "models/activity/activity.entity";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { ReferenceType } from "models/ledgerEntries/type";
import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { TransferEntity } from "models/transfers/transfer.entity";
import { TransferStatus, TransferType } from "models/transfers/transfer.types";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "PAYOUT");


export async function settlePayout(
  reference: string,
  transfer: PaystackTransfer,
): Promise<void> {
  const { payout, journalId } = await ensureCanSettlePayout(reference);

  const settled = await Payouts.update(
    { id: payout.id, status: PayoutStatus.SENT_FOR_PAYOUT },
    {
      status: PayoutStatus.SETTLED,
      journalId,
      providerTransferId: transfer.transfer_code,
      metadata: { ...payout.metadata, [PayoutStatus.SETTLED]: transfer },
    },
  );
  if (settled.affected !== 1) {
    throw new InternalError(
      errors.PAYOUT_STATUS_NOT_ALLOWED("settle", payout.id, payout.status),
    );
  }

  recordPayoutActivity(payout.id, PayoutStatus.SETTLED);
}

export async function failPayout(
  reference: string,
  {
    reason,
    transfer: providerTransfer,
  }: { reason: string; transfer?: PaystackTransfer },
): Promise<void> {
  const { payout, transfer } = await ensureCanFailPayout(reference);
  const journalId = transfer.journalId!;

  const reversedTransfer = await TransferEntity.create({
    type: TransferType.REVERSAL,
    referenceType: transfer.referenceType,
    referenceId: payout.id,
    linkedAccountId: transfer.linkedAccountId,
    originAmount: transfer.destinationAmount,
    originCurrency: transfer.destinationCurrency,
    destinationAmount: transfer.originAmount,
    destinationCurrency: transfer.originCurrency,
    senderId: transfer.recipientId,
    recipientId: transfer.senderId,
  }).save();

  await transferValue({ transfer: reversedTransfer, journalId });

  await Promise.all([
    TransferEntity.update(
      { id: transfer.id },
      { status: TransferStatus.SETTLED, journalId },
    ),
    Payouts.update(
      { id: payout.id },
      {
        status: PayoutStatus.FAILED,
        errorMessage: reason,
        reverseTransferId: reversedTransfer.id,
        ...(providerTransfer && {
          providerTransferId: providerTransfer.transfer_code,
          metadata: {
            ...payout.metadata,
            [PayoutStatus.FAILED]: providerTransfer,
          },
        }),
      },
    ),
  ]);

  recordPayoutActivity(payout.id, PayoutStatus.FAILED, { reason });
}


export async function ensureCanSettlePayout(
  reference: string,
): Promise<{ payout: Payouts; journalId: string | null }> {
  if (!isUuid(reference)) {
    throw new InternalError(errors.PAYOUT_NOT_FOUND(reference));
  }
  const payout = await Payouts.getPayout({ id: reference });
  if (!payout) throw new InternalError(errors.PAYOUT_NOT_FOUND(reference));
  if (payout.status !== PayoutStatus.SENT_FOR_PAYOUT) {
    throw new InternalError(
      errors.PAYOUT_STATUS_NOT_ALLOWED("settle", payout.id, payout.status),
    );
  }

  const { status, journalId } = await TransferEntity.findOneByOrFail({
    id: payout.transferId,
  });
  if (status !== TransferStatus.SETTLED) {
    throw new InternalError(
      errors.TRANSFER_INVARIANT_VIOLATION(
        `payout ${payout.id} transfer is ${status}, not SETTLED`,
      ),
    );
  }
  return { payout, journalId };
}

const FAILABLE_PAYOUT_STATUSES = [
  PayoutStatus.PROCESSING,
  PayoutStatus.SENT_FOR_PAYOUT,
];

export async function ensureCanFailPayout(
  reference: string,
): Promise<{ payout: Payouts; transfer: TransferEntity }> {
  if (!isUuid(reference)) {
    throw new InternalError(errors.PAYOUT_NOT_FOUND(reference));
  }
  const payout = await Payouts.getPayout({ id: reference });
  if (!payout) throw new InternalError(errors.PAYOUT_NOT_FOUND(reference));
  if (!FAILABLE_PAYOUT_STATUSES.includes(payout.status)) {
    throw new InternalError(
      errors.PAYOUT_STATUS_NOT_ALLOWED("fail", payout.id, payout.status),
    );
  }

  const transfer = await TransferEntity.findOneByOrFail({
    id: payout.transferId,
  });
  if (transfer.status !== TransferStatus.SETTLED) {
    throw new InternalError(
      errors.TRANSFER_INVARIANT_VIOLATION(
        `payout ${payout.id} transfer is ${transfer.status}, not SETTLED`,
      ),
    );
  }

  const refunded = await LedgerEntriesEntity.existsBy({
    journalId: transfer.journalId!,
    userId: transfer.senderId,
    amount: MoreThan("0"),
  });
  if (refunded) {
    throw new InternalError(
      errors.TRANSFER_INVARIANT_VIOLATION(
        `payout ${payout.id} transfer ${transfer.id} was already refunded`,
      ),
    );
  }

  if (payout.reverseTransferId) {
    const reversedTransfer = await TransferEntity.findOneByOrFail({
      id: payout.reverseTransferId,
    });
    if (reversedTransfer.status === TransferStatus.SETTLED) {
      throw new InternalError(
        errors.TRANSFER_INVARIANT_VIOLATION(
          `payout ${payout.id} reversedTransfer ${reversedTransfer.id} is already SETTLED`,
        ),
      );
    }
  }
  return { payout, transfer };
}

function recordPayoutActivity(
  payoutId: string,
  status: PayoutStatus,
  metadata: Record<string, unknown> = {},
): void {
  ActivityEntity.recordActivity({
    referenceType: ReferenceType.PAYOUT,
    referenceId: payoutId,
    status,
    metadata,
  }).catch((e) => {
    logger.error(e.message);
  });
}
