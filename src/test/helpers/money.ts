import { randomUUID } from "crypto";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { executeTransfer } from "controllers/transfers";
import { seedBaseNgn } from "../../jobs/one-off/seedBaseNgn";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { JournalEntity } from "models/journals/journal.entity";
import { getBaseUserId } from "models/ledgerEntries/type";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { LinkedAccountType } from "models/linkedAccounts/linked_accounts.types";
import {
  MoneyReferenceType,
  TransferType,
} from "models/transfers/transfer.types";
import { TransferEntity } from "models/transfers/transfer.entity";
import { UserEntity } from "models/users/users.entity";
import { Provider, Currency } from "utils/types";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

export const NGN = Currency.NGN;
export const BASE_NGN = getBaseUserId(NGN);

export function ngn(amount: string) {
  return {
    originAmount: amount,
    destinationAmount: amount,
    currency: NGN,
  };
}

let phoneSeq = 0;

export async function makeWalletUser(role = UserRole.CUSTOMER) {
  phoneSeq += 1;
  const { id } = await UserEntity.createUser({
    email: `wallet${phoneSeq}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: `+23482000${String(phoneSeq).padStart(5, "0")}`,
    role,
    status: UserStatus.ACTIVE,
  });
  await AccountBalanceEntity.createUserAccountBalance({
    userId: id,
    currency: NGN,
  });
  return id;
}

export async function makeFundingTransfer(userId: string, amount: string) {
  await seedBaseNgn();
  const walletFundingId = randomUUID();
  const journal = await JournalEntity.save({
    referenceType: MoneyReferenceType.WALLET_FUNDING,
  });
  const transfer = await TransferEntity.create({
    journalId: journal.id,
    type: TransferType.WALLET_FUNDING,
    ...ngn(amount),
    senderId: BASE_NGN,
    recipientId: userId,
    referenceType: MoneyReferenceType.WALLET_FUNDING,
    referenceId: walletFundingId,
  }).save();
  await WalletFundingEntity.save({
    id: walletFundingId,
    userId,
    provider: Provider.PAYSTACK,
    providerReference: randomUUID(),
    paymentMethod: PaymentMethod.BANK_TRANSFER,
    transferId: transfer.id,
  });
  return transfer;
}

export async function fundUser(userId: string, amount: string) {
  const transfer = await makeFundingTransfer(userId, amount);
  await executeTransfer({ transferId: transfer.id });
  return transfer;
}

export async function makeLinkedAccount(userId: string) {
  const bankAccount = await BankAccountEntity.save({
    bankCode: "058",
    bankName: "GTBank",
    accountNumber: String(Math.random()).slice(2, 12).padEnd(10, "0"),
    accountName: "Bola Ade",
    recipientCode: "RCP_1",
  } as BankAccountEntity);
  return LinkedAccountEntity.save({
    userId,
    bankAccountId: bankAccount.id,
    type: LinkedAccountType.BANK_ACCOUNT,
  } as LinkedAccountEntity);
}
