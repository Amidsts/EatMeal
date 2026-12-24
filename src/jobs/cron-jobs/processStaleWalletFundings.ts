import { In, LessThan } from "typeorm";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { ReferenceType } from "models/ledgerEntries/type";
import { resolveParkedPendingFund } from "controllers/walletFunding";
import {
  processWalletFunding,
  recordFundingActivity,
} from "controllers/paystack/funding";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "PROCESS_STALE_WALLET_FUNDINGS");

/**
 * Recovers rows a crashed or failed funding flow left behind:
 * PROCESSING (stale) -> SETTLED if entries exist, else re-run;
 * POSTED -> SETTLED.
 */
export async function processStaleWalletFundings(): Promise<void> {
  const walletFundings = await WalletFundingEntity.find({
    where: 
      {
        status: In([
          WalletFundingStatus.PROCESSING,
          WalletFundingStatus.POSTED,
        ]),
        updatedAt: LessThan(new Date(Date.now() - 24 * 60 * 60_000)),
      },
    take: 50,
  });

  if (!walletFundings.length) return;

  logger.info("processing stale wallet fundings", {
    count: walletFundings.length,
  });

  for (const walletFunding of walletFundings) {
    try {
      await recoverWalletFunding(walletFunding);
    } catch (error: any) {
      logger.error("failed to recover stuck wallet funding", {
        walletFundingId: walletFunding.id,
        error: error?.message,
      });
    }
  }
}

async function recoverWalletFunding(
  walletFunding: WalletFundingEntity,
): Promise<void> {
  const hasEntries = await LedgerEntriesEntity.hasEntries({
    referenceType: ReferenceType.WALLET_FUNDING,
    referenceId: walletFunding.id,
    userId: walletFunding.userId,
  });

  if (hasEntries) {
    const settled = await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id, status: walletFunding.status },
      { status: WalletFundingStatus.SETTLED },
    );
    if (settled) {
      await recordFundingActivity(
        walletFunding.id,
        WalletFundingStatus.SETTLED,
        {
          fromStatus: walletFunding.status,
          recoveredBy: "processStaleWalletFundings",
        },
      );
      await resolveParkedPendingFund(walletFunding.id);
    }
    return;
  }

  if (walletFunding.status !== WalletFundingStatus.PROCESSING) {
    logger.error("critical: POSTED wallet funding has no entries", {
      walletFundingId: walletFunding.id,
    });
    return;
  }

  const released = await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id, status: WalletFundingStatus.PROCESSING },
    { status: WalletFundingStatus.PENDING },
  );
  if (released) await processWalletFunding(walletFunding);
}
