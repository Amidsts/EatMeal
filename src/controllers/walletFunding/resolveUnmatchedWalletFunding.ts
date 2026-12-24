import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { ActivityEntity } from "models/activity/activity.entity";
import { getUser } from "controllers/auth/util_auth";
import { getArrayConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { creditWalletFunding } from "controllers/paystack/funding";
import { resolveParkedPendingFund } from "controllers/walletFunding";
import { submitPayout } from "controllers/payout/requestPayout";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING_OPS");

const WALLET_FUNDING_REFUND_KIND = "wallet_funding_refund";

/**
 * Ops matches a parked (AWAITING_APPROVAL) wallet funding to a user:
 * Dr base_ngn · Cr user, then SETTLED and the pending_fund resolved.
 */
export async function resolveUnmatchedWalletFunding({
  adminId,
  walletFundingId,
  userId,
}: {
  adminId: string;
  walletFundingId: string;
  userId: string;
}): Promise<WalletFundingEntity> {
  await ensureWalletOpsAdmin(adminId);
  await getUser(userId);

  return withParkedWalletFunding(walletFundingId, async (walletFunding) => {
    try {
      await creditWalletFunding({
        walletFundingId,
        userId,
        amount: walletFunding.amount,
        currency: walletFunding.currency,
        from: WalletFundingStatus.AWAITING_APPROVAL,
      });
    } catch (error: any) {
      const posted = await LedgerEntriesEntity.hasEntry({
        referenceType: ReferenceType.WALLET_FUNDING,
        referenceId: walletFundingId,
        userId,
        direction: "credit",
      });
      if (!posted) throw error;

      // money moved, SETTLED stamp failed: processStaleWalletFundings finishes it
      await WalletFundingEntity.updateWalletFunding(
        {
          id: walletFundingId,
          status: WalletFundingStatus.AWAITING_APPROVAL,
        },
        {
          userId,
          errorMessage: error?.message,
          status: WalletFundingStatus.POSTED,
        },
      );
      logger.error("resolved wallet funding posted but not settled", {
        walletFundingId,
        error: error?.message,
      });
    }

    await resolveParkedPendingFund(walletFundingId);
    ActivityEntity.recordActivity({
      referenceType: ReferenceType.WALLET_FUNDING,
      referenceId: walletFundingId,
      status: "OPS_RESOLVED",
      metadata: { adminId, userId },
    }).catch((e) => {
      logger.error(e.message);
    });
  });
}

/**
 * Ops gives up matching and sends the money back to the sender. No entries:
 * this funding never credited a balance. The Payout carries the
 * outbound transfer and is marked so applyPayoutEvent posts no undo.
 */
export async function refundUnmatchedWalletFunding({
  adminId,
  walletFundingId,
  recipientCode,
}: {
  adminId: string;
  walletFundingId: string;
  recipientCode: string;
}): Promise<WalletFundingEntity> {
  await ensureWalletOpsAdmin(adminId);

  let refund: Payouts;
  const walletFunding = await withParkedWalletFunding(
    walletFundingId,
    async (walletFunding) => {
      ({ payout: refund } = await Payouts.insertData({
        providerReference: `wallet_funding_refund_${walletFundingId}`,
        // the unmatched sender has no users row; base_ngn owns the refund
        userId: getBaseUserId(walletFunding.currency),
        amount: walletFunding.amount,
        currency: walletFunding.currency,
        recipientCode,
        status: PayoutStatus.PENDING,
        metadata: { kind: WALLET_FUNDING_REFUND_KIND, walletFundingId },
      }));

      const refunded = await WalletFundingEntity.updateWalletFunding(
        {
          id: walletFundingId,
          status: WalletFundingStatus.AWAITING_APPROVAL,
        },
        { status: WalletFundingStatus.REFUNDED },
      );
      if (!refunded) {
        throw new RouteError(
          { message: errors.WALLET_FUNDING_NOT_AWAITING_APPROVAL },
          400,
        );
      }

      await resolveParkedPendingFund(walletFundingId);
      ActivityEntity.recordActivity({
        referenceType: ReferenceType.WALLET_FUNDING,
        referenceId: walletFundingId,
        status: WalletFundingStatus.REFUNDED,
        metadata: { adminId, payoutId: refund.id },
      }).catch((e) => {
        logger.error(e.message);
      });
    },
  );

  // outside the lock: never hold it while waiting on Paystack
  await submitPayout(refund!);
  return walletFunding;
}

async function withParkedWalletFunding(
  walletFundingId: string,
  fn: (walletFunding: WalletFundingEntity) => Promise<void>,
): Promise<WalletFundingEntity> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet:fund:${walletFundingId}`,
  );
  if (lockExists) {
    throw new RouteError({ message: errors.WALLET_FUNDING_IN_PROGRESS }, 400);
  }

  try {
    const walletFunding = await WalletFundingEntity.getWalletFunding({
      id: walletFundingId,
    });
    if (!walletFunding) {
      throw new RouteError({ message: errors.WALLET_FUNDING_NOT_FOUND }, 404);
    }
    if (walletFunding.status !== WalletFundingStatus.AWAITING_APPROVAL) {
      throw new RouteError(
        { message: errors.WALLET_FUNDING_NOT_AWAITING_APPROVAL },
        400,
      );
    }

    await fn(walletFunding);
    return (await WalletFundingEntity.getWalletFunding({
      id: walletFundingId,
    }))!;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function ensureWalletOpsAdmin(adminId: string): Promise<void> {
  const whitelistedAdmins = await getArrayConfig<string>(
    ConfigKeys.WALLET_OPS_WHITELISTED_ADMINS,
    [],
  );
  if (!whitelistedAdmins.includes(adminId)) {
    logger.info("admin not whitelisted for wallet ops", { adminId });
    throw new RouteError({ message: errors.WALLET_OPS_NOT_ALLOWED }, 403);
  }
}
