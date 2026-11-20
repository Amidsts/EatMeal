import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import { UserEntity } from "models/users/users.entity";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";
import { Currency } from "utils/types";

export type WalletView = {
  balance: AccountBalanceEntity;
  bankAccount: BankAccountEntity | null;
};

export interface InitializeTransactionParams {
  userId: string;
  email: string;
  amount: number;
  currency: Currency;
  paymentMethod: PaymentMethod;
  reference: string;
}

export interface InitializeTransactionResult {
  reference: string;
  authorizationUrl: string;
}

/**
 * TVerified: the provider's verified-transaction shape (e.g. PaystackTransaction).
 * The handler registry stores handlers as TransactionProviderHandler<unknown>.
 */
export interface TransactionProviderHandler<TVerified = unknown> {
  createWallet: (user: UserEntity) => Promise<WalletView>;
  initializeTransaction: (
    params: InitializeTransactionParams,
  ) => Promise<InitializeTransactionResult>;
  verifyTransaction: (reference: string) => Promise<TVerified>;
}
