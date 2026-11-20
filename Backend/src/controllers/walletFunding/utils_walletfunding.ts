import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

export const paymentChannel = {
  [PaymentMethod.CARD]: "card",
  [PaymentMethod.USSD]: "ussd",
  [PaymentMethod.BANK_TRANSFER]: "bank",
};