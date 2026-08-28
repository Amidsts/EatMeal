import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getUser } from "controllers/auth/util_auth";
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import { BankAccountType } from "models/bankAccount/bank_account.types";
import { createProviderBankAccount } from "./bankAccountProvider";
import createLogger, { ModuleType } from "utils/logger";
import { CurrencyForCountry } from "utils/types";

const logger = createLogger(ModuleType.Controller, "WALLET");

export async function createWallet(userId: string): Promise<WalletEntity> {
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet:create:${userId}`,
  );
  if (lockExists) {
    throw new RouteError(
      "Wallet creation already in progress, please try again shortly",
      400,
    );
  }

  try {
    const user = await getUser(userId);

    const existingWallet = await WalletEntity.getWallet({
      userId,
      type: WalletType[user.role],
    });
    if (existingWallet) {
      logger.info("wallet already exists for user", { userId });
      return existingWallet;
    }

    const account = await createProviderBankAccount({
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phoneNumber,
    });

    await BankAccountEntity.createBankAccount({
      userId,
      accountNumber: account.accountNumber,
      accountName: account.accountName,
      bankName: account.bankName,
      bankCode: account.bankCode,
      customerCode: account.customerCode,
      type: BankAccountType.NUBAN,
      provider: account.provider,
      status: account.status,
      details: account.details,
    });

    const wallet = await WalletEntity.createWallet({
      userId,
      type: WalletType[user.role],
      currency: CurrencyForCountry[user.country],
    });

    logger.info("wallet created", { userId, walletId: wallet.id });
    return wallet;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function getWallet(userId: string): Promise<WalletEntity> {
  const user = await getUser(userId);

  const wallet = await WalletEntity.getWallet({
    userId,
    type: WalletType[user.role],
  });
  if (!wallet) {
    throw new RouteError("Wallet not found", 404);
  }

  return wallet;
}
