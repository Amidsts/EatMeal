import { RouteError } from "configs/errors";
import { getProviderHandler } from "controllers/providers";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { AppDataSource } from "models/datasource";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { LinkedAccountType } from "models/linkedAccounts/linked_accounts.types";
import { UserEntity } from "models/users/users.entity";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Controller, "BANK_ACCOUNTS");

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

  const bankAccount = await AppDataSource.transaction(async (manager) => {
    // serialises concurrent adds for the same user so only one stays active
    await manager
      .getRepository(UserEntity)
      .createQueryBuilder("user")
      .setLock("pessimistic_write")
      .where("user.id = :id", { id: userId })
      .getOne();

    const repo = manager.getRepository(BankAccountEntity);
    await repo
      .createQueryBuilder()
      .update()
      .set({ isActive: false })
      .where("is_active = true")
      .andWhere(
        `id IN (SELECT bank_account_id FROM linked_accounts WHERE user_id = :userId)`,
        { userId },
      )
      .execute();

    const bankAccount = await repo.save({
      bankCode,
      bankName: recipient.bankName,
      accountNumber,
      accountName: recipient.accountName,
      recipientCode: recipient.recipientCode,
      isActive: true,
    });

    await manager.getRepository(LinkedAccountEntity).save({
      bankAccountId: bankAccount.id,
      userId,
      type: LinkedAccountType.BANK_ACCOUNT,
    });

    return bankAccount;
  });

  logger.info("bank account added", {
    userId,
    provider,
    bankAccountId: bankAccount.id,
  });
  return bankAccount;
}

export async function getActiveBankAccount(
  userId: string,
): Promise<BankAccountEntity> {
  const bankAccount = await BankAccountEntity.getActiveBankAccount(userId);
  if (!bankAccount) throw new RouteError({ message: errors.BANK_ACCOUNT_NOT_FOUND }, 404);
  return bankAccount;
}
