import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

export interface InitiateWalletFundingPayload {
  userId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  idempotencyKey?: string;
}
