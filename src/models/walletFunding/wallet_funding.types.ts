export enum WalletFundingStatus {
  PENDING = "PENDING",
  // claimed by the charge webhook flow (atomic PENDING -> PROCESSING)
  PROCESSING = "PROCESSING",
  // ledger entries exist but the SETTLED stamp failed; processStaleWalletFundings finishes it
  POSTED = "POSTED",
  SETTLED = "SETTLED",
  FAILED = "FAILED",
  SUBMITTED = "SUBMITTED", //transaction initialisation sent to provider
  REFUNDED = "REFUNDED",
  // verified at the provider but unmatched customer_code or over the
  // WALLET_MAX_BALANCE cap, parked in pending_funds for ops to resolve/refund
  AWAITING_APPROVAL = "AWAITING_APPROVAL",
}

export enum PaymentMethod {
  CARD = "CARD",
  BANK_TRANSFER = "BANK_TRANSFER",
  USSD = "USSD",
}
