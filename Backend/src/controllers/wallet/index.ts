import { v4 as uuidv4 } from "uuid";
import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getUser } from "controllers/auth/util_auth";
import { UserRole } from "controllers/users/types_users";
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import { BankAccountType } from "models/bankAccount/bank_account.types";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import {
  WalletFundingStatus,
  PaymentMethod,
} from "models/walletFunding/wallet_funding.types";
import { getActivePaymentProviderHandler } from "controllers/providers";
import { createProviderBankAccount } from "./bankAccountProvider";
import createLogger, { ModuleType } from "utils/logger";
import { toMoney } from "utils/money";
import { CurrencyForCountry } from "utils/types";
import { InitiateWalletFundingPayload } from "./types_wallet";
import { paymentChannel } from "./utils_wallet";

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

/**
 * @desc card/USSD funding, app-initiated. Nothing is credited here; this only
 * starts the payment, the webhook is the sole source of truth for success.
 */
export async function initiateWalletFunding({
  userId,
  amount,
  paymentMethod,
  idempotencyKey,
}: InitiateWalletFundingPayload): Promise<{
  reference: string;
  authorizationUrl: string | null;
}> {
  if (paymentMethod === PaymentMethod.BANK_TRANSFER) {
    throw new RouteError(
      "Bank transfer funding happens by transferring directly to your Nuban.",
      400,
    );
  }
  const user = await getUser(userId);
  if (user.role !== UserRole.CUSTOMER) {
    throw new RouteError("Only customers can fund a wallet", 400);
  }

  const wallet = await createWallet(userId);
  const reference = idempotencyKey ?? `fund_${uuidv4()}`;

  let walletFunding = await WalletFundingEntity.getWalletFunding({
    providerReference: reference,
  });
  if (walletFunding) {
    if (
      walletFunding.status === WalletFundingStatus.PENDING ||
      walletFunding.status === WalletFundingStatus.SETTLED
    ) {
      logger.info("duplicate wallet funding initiate, returning existing", {
        userId,
        reference,
      });
      return {
        reference: walletFunding.providerReference,
        authorizationUrl:
          (walletFunding.providerMetadata?.authorization_url as string) ?? null,
      };
    }

    throw new RouteError(
      "This funding attempt already failed. Please retry with a new request.",
      400,
    );
  }

  const { provider, handler } = await getActivePaymentProviderHandler();
  walletFunding = await WalletFundingEntity.insertData({
    walletId: wallet.id,
    userId,
    provider,
    paymentMethod,
    amount: toMoney(amount),
    currency: wallet.currency,
    status: WalletFundingStatus.PENDING,
  });

  let transaction;
  try {
    transaction = await handler.initializeTransaction({
      email: user.email,
      amount,
      reference,
      channels: [paymentChannel[paymentMethod]],
    });
  } catch (error) {
    await WalletFundingEntity.updateWalletFunding(
      { id: walletFunding.id },
      { errorMessage: error.message, providerMetadata: transaction },
    );
    throw error;
  }

  await WalletFundingEntity.updateWalletFunding(
    { id: walletFunding.id },
    {
      providerMetadata: transaction,
      status: WalletFundingStatus.PROCESSING,
      providerReference: transaction?.reference,
    },
  );

  logger.info("wallet funding initiated", { userId, reference, provider });
  return { reference, authorizationUrl: transaction.authorization_url ?? null };
}
