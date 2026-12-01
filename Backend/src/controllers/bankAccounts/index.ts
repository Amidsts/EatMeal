import { RouteError } from "configs/errors";
import { getUser } from "controllers/auth/util_auth";
import { getProviderHandler } from "controllers/providers";
import { UserRole } from "controllers/users/types_users";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { AppDataSource } from "models/datasource";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Controller, "BANK_ACCOUNTS");

const PAYOUT_ROLES = [UserRole.COOK, UserRole.RIDER];

export async function addBankAccount({
  userId,
  accountNumber,
  bankCode,
}: {
  userId: string;
  accountNumber: string;
  bankCode: string;
}): Promise<BankAccountEntity> {
  logger.info("add bank account request", { userId, bankCode });

  const user = await getUser(userId);
  if (!PAYOUT_ROLES.includes(user.role)) {
    throw new RouteError({ message: "Only cooks and riders can add a payout account" }, 403);
  }

  const { provider, handler } = await getProviderHandler();
  const recipient = await handler.createPayoutRecipient({
    accountNumber,
    bankCode,
    currency: Currency.NGN,
  });
  if (!recipient) {
    logger.info("bank account could not be resolved", { userId, bankCode });
    throw new RouteError({ message: errors.BANK_ACCOUNT_NOT_RESOLVED }, 400);
  }

  try {
    const bankAccount = await AppDataSource.transaction(async (manager) => {
      const repo = manager.getRepository(BankAccountEntity);
      await repo.update({ userId, isActive: true }, { isActive: false });

      return repo.save({
        userId,
        bankCode,
        bankName: recipient.bankName,
        accountNumber,
        accountName: recipient.accountName,
        recipientCode: recipient.recipientCode,
        isActive: true,
      });
    });

    logger.info("bank account added", {
      userId,
      provider,
      bankAccountId: bankAccount.id,
    });
    return bankAccount;
  } catch (error: any) {
    if (error?.code === "23505") {
      throw new RouteError({ message: "A bank account update is already in progress" }, 409);
    }
    throw error;
  }
}

export async function getActiveBankAccount(
  userId: string,
): Promise<BankAccountEntity> {
  const bankAccount = await BankAccountEntity.getActiveBankAccount(userId);
  if (!bankAccount) throw new RouteError({ message: errors.BANK_ACCOUNT_NOT_FOUND }, 404);
  return bankAccount;
}
