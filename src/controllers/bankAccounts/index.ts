import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getProviderHandler } from "controllers/providers";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { BankEntity } from "models/banks/banks.entity";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { LinkedAccountType } from "models/linkedAccounts/linked_accounts.types";
import { In } from "typeorm";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Controller, "BANK_ACCOUNTS");

export async function resolveBankAccount({
  userId,
  accountNumber,
  bankCode,
}: {
  userId: string;
  accountNumber: string;
  bankCode: string;
}): Promise<BankAccountEntity> {
  logger.info("add bank account request", { userId, bankCode });

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `bank_account:${bankCode}:${accountNumber}`,
    1000 * 60 * 15,
  );
  if (lockExists) {
    throw new RouteError(errors.BANK_ACCOUNT_IN_PROGRESS, 409);
  }

  try {
    let bankAccount = await BankAccountEntity.getBankAccount({
      accountNumber,
      bankCode,
    });
    if (!bankAccount) {
      const { handler } = await getProviderHandler();
      const recipient = await handler.createPayoutRecipient({
        accountNumber,
        bankCode,
        currency: Currency.NGN,
      });
      if (!recipient) {
        logger.info("bank account could not be resolved", { userId, bankCode });
        throw new RouteError(errors.BANK_ACCOUNT_NOT_RESOLVED, 400);
      }

      await BankAccountEntity.createQueryBuilder()
        .insert()
        .values({
          bankCode,
          bankName: recipient.bankName,
          accountNumber,
          accountName: recipient.accountName,
          recipientCode: recipient.recipientCode,
        })
        .orIgnore()
        .execute();
      bankAccount = await BankAccountEntity.findOneByOrFail({
        accountNumber,
        bankCode,
      });
    }

    await LinkedAccountEntity.createQueryBuilder()
      .insert()
      .values({
        bankAccountId: bankAccount.id,
        userId,
        type: LinkedAccountType.BANK_ACCOUNT,
      })
      .orIgnore()
      .execute();

    logger.info("bank account linked", {
      userId,
      bankAccountId: bankAccount.id,
    });
    return bankAccount;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function getBanks(userId: string): Promise<BankEntity[]> {
  const address = await AddressEntity.findOneBy({
    userId,
    type: In([AddressType.KITCHEN_ADDRESS, AddressType.HOME_ADDRESS]),
  });
  if (!address) throw new RouteError(errors.ADDRESS_NOT_FOUND, 404);

  return BankEntity.find({
    where: { country: address.country },
    order: { name: "ASC" },
  });
}
