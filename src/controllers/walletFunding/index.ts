import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  WalletFundingStatus,
} from "models/walletFunding/wallet_funding.types";
import { ReferenceType } from "models/ledgerEntries/type";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundParkReason,
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { ActivityEntity } from "models/activity/activity.entity";
import { recordFundingActivity } from "controllers/paystack/funding";
import { PaystackTransactionResponse } from "controllers/paystack/types_paystack";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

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
    ActivityEntity.recordActivity({
      referenceType: ReferenceType.PENDING_FUND,
      referenceId: pendingFund.id,
      status: PendingFundStatus.RESOLVED,
      metadata: { fromStatus: PendingFundStatus.PENDING, walletFundingId },
    }).catch((e) => {
      logger.error(e.message);
    });
  }
}

export async function holdWalletFundingForReview({
  walletFunding,
  webhookData,
  reason,
}: {
  walletFunding: WalletFundingEntity;
  webhookData?: PaystackTransactionResponse;
  reason: PendingFundParkReason;
}): Promise<void> {
  const { userId, amount, currency } = walletFunding;
  await PendingFundEntity.insertData({
    amount,
    currency,
    referenceType: PendingFundReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    metadata: { reason, userId },
  });

  await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id, status: walletFunding.status },
    {
      amount,
      currency: currency as WalletFundingEntity["currency"],
      // webhook payload; absent on the processStaleWalletFundings path, so metadata is left as-is
      ...(webhookData && {
        providerMetadata: {
          ...walletFunding.providerMetadata,
          [WalletFundingStatus.AWAITING_APPROVAL]: webhookData,
        },
      }),
      errorMessage: reason,
      status: WalletFundingStatus.AWAITING_APPROVAL,
    },
  );

  await recordFundingActivity(
    walletFunding.id,
    WalletFundingStatus.AWAITING_APPROVAL,
    { reason },
  );
}
