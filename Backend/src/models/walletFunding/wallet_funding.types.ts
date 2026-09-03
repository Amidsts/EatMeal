export enum WalletFundingStatus {
  PENDING = "PENDING",
  SETTLED = "SETTLED",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
  PROCESSING = "PROCESSING",
  // paid at the provider but the depositor's customer_code doesn't match any
  // BankAccountEntity — needs manual reconciliation before it can be credited
  AWAITING_APPROVAL = "AWAITING_APPROVAL",
}

export enum PaymentMethod {
  CARD = "CARD",
  BANK_TRANSFER = "BANK_TRANSFER",
  USSD = "USSD",
}
