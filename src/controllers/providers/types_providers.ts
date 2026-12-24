import { Nubans } from "models/nuban/nuban.entity";
import { UserEntity } from "models/users/users.entity";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";
import { Currency } from "utils/types";

export interface InitializeTransactionParams {
  userId: string;
  email: string;
  amount: number;
  currency: Currency;
  paymentMethod: PaymentMethod;
}

export interface InitializeTransactionResult {
  authorizationUrl: string;
}

/**
 * TVerified: the provider's verified-transaction shape (e.g. PaystackTransaction).
 * The handler registry stores handlers as TransactionProviderHandler<unknown>.
 */
export interface CreatePayoutRecipientParams {
  accountNumber: string;
  bankCode: string;
  currency: Currency;
}

export type CreatePayoutRecipientResult = {
  accountName: string;
  bankName: string;
  recipientCode: string;
} | null;

export interface InitiatePayoutParams {
  amount: string;
  currency: Currency;
  recipientCode: string;
  reference: string;
}

export interface InitiatePayoutResult {
  providerTransferId?: string;
  data: unknown;
}

export interface TransactionProviderHandler<TVerified = unknown> {
  createNuban: (user: UserEntity) => Promise<Nubans>;
  initializeTransaction: (
    params: InitializeTransactionParams,
  ) => Promise<InitializeTransactionResult>;
  fetchPaystackTransaction: (reference: string) => Promise<TVerified>;
  createPayoutRecipient: (
    params: CreatePayoutRecipientParams,
  ) => Promise<CreatePayoutRecipientResult>;
  initiatePayout: (params: InitiatePayoutParams) => Promise<InitiatePayoutResult>;
}
