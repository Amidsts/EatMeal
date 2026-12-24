import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getUser } from "controllers/auth/util_auth";
import { getProviderHandler } from "controllers/providers";
import { getNuban } from "controllers/nuban";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  PaymentMethod,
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
import { errors } from "utils/errors";
import { CurrencyForCountry } from "utils/types";
import { InitiateWalletFundingPayload } from "./types_walletfunding";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

const WALLET_FUNDING_INIT_LOCK_MS = 30_000;

/**
 * card/USSD funding, app-initiated. Nothing is credited here; this only
 * starts the payment, the webhook is the sole source of truth for success.
 */
export async function initiateWalletFunding({
  userId,
  amount,
  paymentMethod,
}: InitiateWalletFundingPayload): Promise<{
  authorizationUrl: string | null;
}> {
  if (![PaymentMethod.USSD, PaymentMethod.CARD].includes(paymentMethod)) {
    throw new RouteError(
      {
        message:
          "Bank transfer funding happens by transferring directly to your Nuban.",
      },
      400,
    );
  }

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet_funding_init:${userId}`,
    WALLET_FUNDING_INIT_LOCK_MS,
  );
  if (lockExists) {
    throw new RouteError({ message: errors.WALLET_FUNDING_IN_PROGRESS }, 400);
  }

  try {
    const user = await getUser(userId);
    const { provider, handler } = await getProviderHandler();
    await getNuban({ userId, provider });

    const result = await handler.initializeTransaction({
      userId,
      email: user.email,
      amount,
      currency: CurrencyForCountry[user.country],
      paymentMethod,
    });

    logger.info("wallet funding initiated", { userId, provider });
    return result;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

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

export async function parkWalletFunding({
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
